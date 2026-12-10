"use strict";

const http = require("node:http");
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { randomBytes, randomUUID, timingSafeEqual } = require("node:crypto");

const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, "public");
const CHALLENGE_IMAGE = process.env.CHALLENGE_IMAGE || "cslt-ctf-challenges:latest";
const CODEGEN_IMAGE = process.env.CODEGEN_IMAGE || "cslt-ctf-codegen:latest";
const PORT = Number(process.env.PORT || 3000);
const MAX_BODY_BYTES = 32 * 1024;
const MAX_OUTPUT_BYTES = 16 * 1024;
const RUN_TIMEOUT_MS = Number(process.env.RUN_TIMEOUT_MS || 3000);
const MAX_CONCURRENT_RUNS = Number(process.env.MAX_CONCURRENT_RUNS || 12);
const MAX_QUEUE_SIZE = Number(process.env.MAX_QUEUE_SIZE || 100);
const DIFFICULTIES = ["easy", "medium", "hard", "insane"];
const ADMIN_TOKEN = process.env.ADMIN_TOKEN?.trim() || "123456789";
const MAX_ADMIN_FAILURES = 10;
const HINT_STATE_FILE = process.env.HINT_STATE_FILE || path.join(ROOT, ".ctf-state", "hints.json");

function loadChallenges(levelsDir) {
  const ids = fs.readdirSync(levelsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && /^level[1-9][0-9]*$/.test(entry.name))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b, "en", { numeric: true }));

  return ids.map((id, index) => {
    const directory = path.join(levelsDir, id);
    const sources = fs.readdirSync(directory, { withFileTypes: true }).filter(
      (entry) => entry.isFile() && [`${id}.c`, `${id}.cpp`].includes(entry.name)
    );
    if (sources.length !== 1) {
      throw new Error(`${id}: cần đúng một file ${id}.c hoặc ${id}.cpp.`);
    }
    const sourceFile = sources[0].name;
    const metadata = JSON.parse(fs.readFileSync(path.join(directory, "level.json"), "utf8"));
    const { title, summary, concepts, inputMode, generatorEnabled, hint, difficulty = null, requiresFlagFrom = null } = metadata;
    if (inputMode !== "argv" && inputMode !== "stdin") {
      throw new Error(`${id}: inputMode phải là argv hoặc stdin.`);
    }
    if (difficulty !== null && !DIFFICULTIES.includes(difficulty)) {
      throw new Error(`${id}: difficulty phải là một trong ${DIFFICULTIES.join(", ")}.`);
    }
    if (requiresFlagFrom !== null && !ids.slice(0, index).includes(requiresFlagFrom)) {
      throw new Error(id + ": requiresFlagFrom phải trỏ tới một level trước đó.");
    }
    return {
      id, title, summary, concepts, inputMode, generatorEnabled, hint, difficulty, sourceFile, requiresFlagFrom,
      source: path.join(directory, sourceFile),
      binary: `/opt/challenges/${id}`
    };
  });
}

const challenges = loadChallenges(path.join(ROOT, "levels"));
const challengeById = new Map(challenges.map((challenge) => [challenge.id, challenge]));
const unlockTokens = new Map(challenges
  .filter((challenge) => challenge.requiresFlagFrom)
  .map((challenge) => [challenge.id, randomBytes(32).toString("base64url")]));

class RunQueue {
  constructor(limit, maxWaiting) {
    this.limit = limit;
    this.maxWaiting = maxWaiting;
    this.active = 0;
    this.waiting = [];
  }

  async use(task) {
    if (this.active >= this.limit) {
      if (this.waiting.length >= this.maxWaiting) {
        const error = new Error("Hàng đợi đang đầy. Vui lòng thử lại sau.");
        error.statusCode = 503;
        throw error;
      }
      await new Promise((resolve) => this.waiting.push(resolve));
    }

    this.active += 1;
    try {
      return await task();
    } finally {
      this.active -= 1;
      this.waiting.shift()?.();
    }
  }

  stats() {
    return { active: this.active, waiting: this.waiting.length, limit: this.limit };
  }
}

const runQueue = new RunQueue(MAX_CONCURRENT_RUNS, MAX_QUEUE_SIZE);
const rateBuckets = new Map();
const adminFailures = new Map();
let enabledHints = loadEnabledHints();

function loadEnabledHints() {
  try {
    const ids = JSON.parse(fs.readFileSync(HINT_STATE_FILE, "utf8"));
    if (!Array.isArray(ids) || ids.some((id) => typeof id !== "string")) {
      throw new Error("File trạng thái gợi ý không hợp lệ.");
    }
    return new Set(ids.filter((id) => challengeById.has(id)));
  } catch (error) {
    if (error.code === "ENOENT") return new Set();
    throw error;
  }
}

function setHintEnabled(id, enabled) {
  if (enabledHints.has(id) === enabled) return;
  const next = new Set(enabledHints);
  if (enabled) next.add(id);
  else next.delete(id);

  fs.mkdirSync(path.dirname(HINT_STATE_FILE), { recursive: true });
  const temporary = HINT_STATE_FILE + ".tmp";
  fs.writeFileSync(temporary, JSON.stringify([...next]) + "\n", { mode: 0o600 });
  fs.renameSync(temporary, HINT_STATE_FILE);
  enabledHints = next;
}

function json(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff"
  });
  res.end(body);
}

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) {
      const error = new Error("Dữ liệu gửi lên quá lớn.");
      error.statusCode = 413;
      throw error;
    }
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
  } catch {
    const error = new Error("JSON không hợp lệ.");
    error.statusCode = 400;
    throw error;
  }
}

function checkRateLimit(req) {
  const ip = req.socket.remoteAddress || "unknown";
  const now = Date.now();
  const bucket = rateBuckets.get(ip) || { start: now, count: 0 };
  if (now - bucket.start > 60_000) {
    bucket.start = now;
    bucket.count = 0;
  }
  bucket.count += 1;
  rateBuckets.set(ip, bucket);
  if (bucket.count > 60) {
    const error = new Error("Bạn đang chạy quá nhanh. Hãy chờ một chút.");
    error.statusCode = 429;
    throw error;
  }
}

function sandboxArgs({ name, image, command, mounts = [], tmpfsExec = false, attachStdin = false }) {
  const args = [
    "run", "--rm", "--name", name,
    "--network", "none",
    "--memory", "64m", "--memory-swap", "64m",
    "--cpus", "0.50", "--pids-limit", "64",
    "--read-only", "--cap-drop", "ALL",
    "--security-opt", "no-new-privileges",
    "--user", "65534:65534",
    "--tmpfs", tmpfsExec ? "/tmp:rw,exec,nosuid,size=16m" : "/tmp:rw,noexec,nosuid,size=4m"
  ];
  if (attachStdin) args.push("--interactive");
  for (const mount of mounts) args.push("--mount", mount);
  return [...args, image, ...command];
}

function runProcess(command, args, { input = "", timeoutMs = RUN_TIMEOUT_MS, containerName } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ["pipe", "pipe", "pipe"] });
    const stdout = [];
    const stderr = [];
    let outputSize = 0;
    let truncated = false;
    let timedOut = false;

    const terminate = () => {
      child.kill("SIGKILL");
      if (containerName) {
        const cleanup = spawn("docker", ["rm", "-f", containerName], { stdio: "ignore" });
        cleanup.unref();
      }
    };

    const collect = (target) => (chunk) => {
      const remaining = MAX_OUTPUT_BYTES - outputSize;
      if (remaining > 0) target.push(chunk.subarray(0, remaining));
      outputSize += chunk.length;
      if (outputSize > MAX_OUTPUT_BYTES) {
        truncated = true;
        terminate();
      }
    };
    child.stdout.on("data", collect(stdout));
    child.stderr.on("data", collect(stderr));
    child.on("error", reject);

    const timer = setTimeout(() => {
      timedOut = true;
      terminate();
    }, timeoutMs);

    child.on("close", (code, signal) => {
      clearTimeout(timer);
      resolve({
        code,
        signal,
        stdout: Buffer.concat(stdout).toString("utf8"),
        stderr: Buffer.concat(stderr).toString("utf8"),
        timedOut,
        truncated
      });
    });
    child.stdin.on("error", (error) => {
      if (error.code !== "EPIPE") reject(error);
    });
    child.stdin.end(input);
  });
}

async function generateInput(code, language) {
  if (typeof code !== "string" || !code.trim() || code.length > 20_000) {
    const error = new Error("Code sinh input phải có từ 1 đến 20.000 ký tự.");
    error.statusCode = 400;
    throw error;
  }
  if (!new Set(["c", "cpp"]).has(language)) {
    const error = new Error("Ngôn ngữ không hợp lệ.");
    error.statusCode = 400;
    throw error;
  }

  const extension = language === "cpp" ? "cpp" : "c";
  const containerName = `ctf-gen-${randomUUID()}`;
  const compiler = language === "cpp" ? "g++" : "gcc";
  const compileAndRun = `cat > /tmp/main.${extension} && ${compiler} /tmp/main.${extension} -O0 -o /tmp/generator && /tmp/generator`;
  const args = sandboxArgs({
    name: containerName,
    image: CODEGEN_IMAGE,
    command: ["/bin/sh", "-c", compileAndRun],
    tmpfsExec: true,
    attachStdin: true
  });

  const result = await runProcess("docker", args, { input: code, timeoutMs: 5000, containerName });
  if (result.timedOut) throw Object.assign(new Error("Code sinh input đã chạy quá 5 giây."), { statusCode: 408 });
  if (result.truncated) throw Object.assign(new Error("Output của code sinh input quá lớn."), { statusCode: 400 });
  if (result.code !== 0) {
    const error = new Error("Biên dịch/chạy code sinh input thất bại.");
    error.statusCode = 400;
    error.details = result.stderr || result.stdout;
    throw error;
  }
  return result.stdout;
}

async function executeChallenge(challenge, userInput) {
  if (typeof userInput !== "string" || userInput.length > 8_000 || userInput.includes("\0")) {
    const error = new Error("Input không hợp lệ hoặc vượt quá 8.000 ký tự.");
    error.statusCode = 400;
    throw error;
  }
  const containerName = `ctf-run-${randomUUID()}`;
  let command;
  let stdin = "";
  if (challenge.inputMode === "argv") {
    const argument = userInput.replace(/[\r\n]+$/, "");
    if (argument.includes("\n") || argument.includes("\r")) {
      throw Object.assign(new Error("Level này chỉ nhận một dòng tham số."), { statusCode: 400 });
    }
    command = [challenge.binary, argument];
  } else {
    command = [challenge.binary];
    stdin = userInput;
  }

  const args = sandboxArgs({
    name: containerName,
    image: CHALLENGE_IMAGE,
    command,
    attachStdin: challenge.inputMode === "stdin"
  });
  return runProcess("docker", args, { input: stdin, containerName });
}

async function handleRun(req, res, challenge) {
  checkRateLimit(req);
  const body = await readJson(req);
  const startedAt = Date.now();
  const result = await runQueue.use(async () => {
    let input = body.input;
    if (body.mode === "generator") {
      if (!challenge.generatorEnabled) throw Object.assign(new Error("Level này không hỗ trợ code sinh input."), { statusCode: 400 });
      input = await generateInput(body.code, body.language || "cpp");
    }
    return executeChallenge(challenge, input);
  });

  json(res, 200, {
    stdout: result.stdout,
    stderr: result.stderr,
    exitCode: result.code,
    signal: result.signal,
    timedOut: result.timedOut,
    truncated: result.truncated,
    durationMs: Date.now() - startedAt,
    queue: runQueue.stats()
  });
}

function unlockCookie(challenge) {
  return "ctf_unlock_" + challenge.id + "=" + unlockTokens.get(challenge.id);
}

function isUnlocked(req, challenge) {
  return !challenge.requiresFlagFrom ||
    (req.headers.cookie || "").split(";").some((cookie) => cookie.trim() === unlockCookie(challenge));
}

async function handleUnlock(req, res, challenge) {
  if (isUnlocked(req, challenge)) return json(res, 200, { unlocked: true });

  checkRateLimit(req);
  const body = await readJson(req);
  const flag = typeof body?.flag === "string" ? body.flag.trim() : "";
  if (!flag || flag.length > 128 || /[\r\n\0]/.test(flag)) {
    return json(res, 400, { error: "Hãy nhập một flag hợp lệ." });
  }

  const containerName = "ctf-verify-" + randomUUID();
  const args = sandboxArgs({
    name: containerName,
    image: CHALLENGE_IMAGE,
    attachStdin: true,
    command: [
      "/bin/sh", "-c",
      'expected=$(cat -- "$1") || exit 2; IFS= read -r received || exit 2; [ "$received" = "$expected" ]',
      "verify-flag", "/opt/flags/" + challenge.requiresFlagFrom + ".flag"
    ]
  });
  const result = await runQueue.use(() => runProcess("docker", args, {
    input: flag + "\n", containerName
  }));
  if (result.code === 1) return json(res, 403, { error: "Flag chưa đúng." });
  if (result.code !== 0 || result.timedOut || result.truncated) {
    return json(res, 503, { error: "Tạm thời chưa kiểm tra được flag. Hãy thử lại." });
  }

  res.setHeader("Set-Cookie", unlockCookie(challenge) + "; Path=/api/levels; HttpOnly; SameSite=Strict");
  return json(res, 200, { unlocked: true });
}

function visibleHint(req, challenge) {
  return enabledHints.has(challenge.id) && isUnlocked(req, challenge) ? challenge.hint : null;
}

function publicChallenge(req, challenge) {
  const { binary, source, hint, ...safe } = challenge;
  return {
    ...safe,
    hint: visibleHint(req, challenge),
    locked: !isUnlocked(req, challenge),
    sourceUrl: `/api/levels/${challenge.id}/source`
  };
}

function publicHints(req) {
  const hints = {};
  for (const challenge of challenges) {
    const hint = visibleHint(req, challenge);
    if (hint) hints[challenge.id] = hint;
  }
  return hints;
}

function checkAdmin(req) {
  const ip = req.socket.remoteAddress || "unknown";
  const now = Date.now();
  const failures = adminFailures.get(ip);
  if (failures && now - failures.start < 60_000 && failures.count >= MAX_ADMIN_FAILURES) {
    throw Object.assign(new Error("Nhập sai token quá nhiều lần. Hãy thử lại sau một phút."), { statusCode: 429 });
  }

  const received = Buffer.from(String(req.headers["x-admin-token"] || ""));
  const expected = Buffer.from(ADMIN_TOKEN);
  if (received.length === expected.length && timingSafeEqual(received, expected)) {
    adminFailures.delete(ip);
    return;
  }

  const bucket = failures && now - failures.start < 60_000 ? failures : { start: now, count: 0 };
  bucket.count += 1;
  adminFailures.set(ip, bucket);
  throw Object.assign(new Error("Token admin không đúng."), { statusCode: 401 });
}

function adminLevels() {
  return challenges.map(({ id, title, difficulty, hint }) => ({ id, title, difficulty, hint, hintEnabled: enabledHints.has(id) }));
}

async function handleAdmin(req, res, pathname) {
  checkAdmin(req);
  if (req.method === "GET" && pathname === "/api/admin/levels") return json(res, 200, adminLevels());

  const hintMatch = pathname.match(/^\/api\/admin\/levels\/([a-zA-Z0-9_-]+)\/hint$/);
  if (req.method === "POST" && hintMatch) {
    const challenge = challengeById.get(hintMatch[1]);
    if (!challenge) return json(res, 404, { error: "Không tìm thấy level." });
    const body = await readJson(req);
    if (typeof body?.enabled !== "boolean") return json(res, 400, { error: "enabled phải là true hoặc false." });
    setHintEnabled(challenge.id, body.enabled);
    console.log(`[admin] ${body.enabled ? "Bật" : "Tắt"} gợi ý ${challenge.id}`);
    return json(res, 200, adminLevels());
  }
  return json(res, 404, { error: "Không tìm thấy API admin." });
}

async function serveStatic(req, res, pathname) {
  const aliases = { "/": "index.html", "/admin": "admin.html" };
  const requested = aliases[pathname] || pathname.slice(1);
  const filePath = path.resolve(PUBLIC_DIR, requested);
  if (!filePath.startsWith(`${PUBLIC_DIR}${path.sep}`)) return false;
  try {
    const data = await fsp.readFile(filePath);
    const types = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".svg": "image/svg+xml" };
    res.writeHead(200, {
      "Content-Type": types[path.extname(filePath)] || "application/octet-stream",
      "Content-Length": data.length,
      "Cache-Control": "no-cache",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'self'; style-src 'self'; script-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'"
    });
    res.end(data);
    return true;
  } catch (error) {
    if (error.code === "ENOENT" || error.code === "EISDIR") return false;
    throw error;
  }
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    const levelMatch = url.pathname.match(/^\/api\/levels\/([a-zA-Z0-9_-]+)\/(source|run|unlock)$/);

    if (req.method === "GET" && url.pathname === "/api/levels") {
      return json(res, 200, challenges.map((challenge) => publicChallenge(req, challenge)));
    }
    if (req.method === "GET" && url.pathname === "/api/levels/hints") return json(res, 200, publicHints(req));
    if (req.method === "GET" && url.pathname === "/api/hints") {
      res.writeHead(307, { Location: "/api/levels/hints", "Cache-Control": "no-store" });
      return res.end();
    }
    if (req.method === "GET" && url.pathname === "/api/health") return json(res, 200, { ok: true, queue: runQueue.stats() });
    if (url.pathname.startsWith("/api/admin/")) return await handleAdmin(req, res, url.pathname);

    if (levelMatch) {
      const [, id, action] = levelMatch;
      const challenge = challengeById.get(id);
      if (!challenge) return json(res, 404, { error: "Không tìm thấy level." });
      if (action === "unlock" && req.method === "POST") return await handleUnlock(req, res, challenge);
      if (!isUnlocked(req, challenge)) return json(res, 403, { error: "Level này chưa được mở khóa." });
      if (action === "source" && req.method === "GET") {
        return json(res, 200, { source: await fsp.readFile(challenge.source, "utf8") });
      }
      if (action === "run" && req.method === "POST") return await handleRun(req, res, challenge);
    }

    if (req.method === "GET" && await serveStatic(req, res, url.pathname)) return;
    json(res, 404, { error: "Không tìm thấy trang." });
  } catch (error) {
    if (!error.statusCode) console.error(error);
    json(res, error.statusCode || 500, {
      error: error.statusCode ? error.message : "Máy chủ gặp lỗi.",
      details: error.details ? String(error.details).slice(0, 4000) : undefined
    });
  }
});

if (require.main === module) {
  server.listen(PORT, "0.0.0.0", () => {
    console.log(`CTF Lab: http://localhost:${PORT}`);
    console.log(`Trang admin: http://localhost:${PORT}/admin`);
  });
}

module.exports = { server, RunQueue, sandboxArgs, loadChallenges };
