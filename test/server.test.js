"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { mkdtempSync, rmSync } = require("node:fs");
const { execFileSync } = require("node:child_process");
process.env.ADMIN_TOKEN = "test-admin-token";
const stateDirectory = mkdtempSync(path.join(os.tmpdir(), "ctf-hints-"));
process.env.HINT_STATE_FILE = path.join(stateDirectory, "hints.json");
test.after(() => rmSync(stateDirectory, { recursive: true, force: true }));
const { server, RunQueue, sandboxArgs, loadChallenges } = require("../server");

test("discovers C and C++ level folders in numeric order", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "ctf-levels-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));

  for (const [id, extension] of [["level10", "cpp"], ["level1", "c"], ["level2", "c"]]) {
    const dir = path.join(root, id);
    await fs.mkdir(dir);
    await fs.writeFile(path.join(dir, "level.json"), JSON.stringify({ title: id, inputMode: "stdin" }));
    await fs.writeFile(path.join(dir, `${id}.${extension}`), "int main(void) { return 0; }");
  }
  await fs.mkdir(path.join(root, "drafts"));

  const levels = loadChallenges(root);
  assert.deepEqual(levels.map((level) => level.id), ["level1", "level2", "level10"]);
  assert.equal(levels[2].sourceFile, "level10.cpp");
  assert.equal(levels[2].binary, "/opt/challenges/level10");
});

test("HTTP API serves the level catalog, source and homepage", async (t) => {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  const levelsResponse = await fetch(`${base}/api/levels`);
  assert.equal(levelsResponse.status, 200);
  const levels = await levelsResponse.json();
  assert.equal(levels[0].id, "level1");
  assert.equal(levels[0].locked, false);
  assert.equal(levels[0].sourceFile, "level1.c");
  assert.equal("binary" in levels[0], false);
  assert.equal("source" in levels[0], false);

  const sourceResponse = await fetch(`${base}${levels[0].sourceUrl}`);
  assert.equal(sourceResponse.status, 200);
  assert.match((await sourceResponse.json()).source, /static void print_flag/);

  const homepageResponse = await fetch(`${base}/`);
  assert.equal(homepageResponse.status, 200);
  assert.match(await homepageResponse.text(), /<title>Basecamp CTF<\/title>/);

  const locked = levels.find((level) => level.id === "level2");
  assert.equal(locked.requiresFlagFrom, "level1");
  assert.equal(locked.locked, true);
  const lockedSource = await fetch(`${base}${locked.sourceUrl}`, {
    headers: { Cookie: "ctf_unlock_level2=invalid" }
  });
  assert.equal(lockedSource.status, 403);
  const lockedRun = await fetch(`${base}/api/levels/level2/run`, { method: "POST" });
  assert.equal(lockedRun.status, 403);
  const emptyFlag = await fetch(`${base}/api/levels/level2/unlock`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ flag: "" })
  });
  assert.equal(emptyFlag.status, 400);
  assert.equal(emptyFlag.headers.has("set-cookie"), false);
});

test("sandbox uses required isolation flags", () => {
  const args = sandboxArgs({ name: "test", image: "image", command: ["/bin/true"] });
  const joined = args.join(" ");
  assert.match(joined, /--network none/);
  assert.match(joined, /--read-only/);
  assert.match(joined, /--cap-drop ALL/);
  assert.match(joined, /no-new-privileges/);
  assert.match(joined, /--pids-limit 64/);
  assert.equal(args.at(-2), "image");
});

test("sandbox attaches piped stdin before the image without allocating a TTY", () => {
  const args = sandboxArgs({
    name: "test",
    image: "image",
    command: ["/bin/true"],
    attachStdin: true
  });
  assert.ok(args.includes("--interactive"));
  assert.ok(args.indexOf("--interactive") < args.indexOf("image"));
  assert.ok(!args.includes("--tty"));
});

test("run queue never exceeds concurrency limit", async () => {
  const queue = new RunQueue(2, 10);
  let active = 0;
  let maximum = 0;
  const tasks = Array.from({ length: 8 }, () => queue.use(async () => {
    active += 1;
    maximum = Math.max(maximum, active);
    await new Promise((resolve) => setTimeout(resolve, 10));
    active -= 1;
  }));
  await Promise.all(tasks);
  assert.equal(maximum, 2);
  assert.deepEqual(queue.stats(), { active: 0, waiting: 0, limit: 2 });
});

test("run queue rejects when waiting room is full", async () => {
  const queue = new RunQueue(1, 1);
  let release;
  const blocker = new Promise((resolve) => { release = resolve; });
  const first = queue.use(() => blocker);
  const second = queue.use(async () => {});
  await assert.rejects(queue.use(async () => {}), { statusCode: 503 });
  release();
  await Promise.all([first, second]);
});

test("hints stay hidden until an admin enables them", async (t) => {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const admin = { "X-Admin-Token": "test-admin-token", "Content-Type": "application/json" };

  const levels = await (await fetch(`${base}/api/levels`)).json();
  assert.ok(levels.every((level) => level.hint === null));
  assert.deepEqual(await (await fetch(`${base}/api/levels/hints`)).json(), {});
  const redirect = await fetch(`${base}/api/hints`, { redirect: "manual" });
  assert.equal(redirect.status, 307);
  assert.equal(redirect.headers.get("location"), "/api/levels/hints");

  assert.equal((await fetch(`${base}/api/admin/levels`)).status, 401);
  assert.equal((await fetch(`${base}/api/admin/levels`, { headers: { "X-Admin-Token": "wrong" } })).status, 401);
  const adminLevels = await (await fetch(`${base}/api/admin/levels`, { headers: admin })).json();
  assert.equal(typeof adminLevels[0].hint, "string");
  assert.equal(adminLevels[0].hintEnabled, false);

  const enable = (id, enabled) => fetch(`${base}/api/admin/levels/${id}/hint`, {
    method: "POST", headers: admin, body: JSON.stringify({ enabled })
  });
  assert.equal((await enable("level1", true)).status, 200);
  assert.equal((await enable("level2", true)).status, 200);
  assert.equal((await fetch(`${base}/api/admin/levels/level1/hint`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ enabled: true })
  })).status, 401);

  const hints = await (await fetch(`${base}/api/levels/hints`)).json();
  assert.deepEqual(Object.keys(hints), ["level1"]);
  const visible = await (await fetch(`${base}/api/levels`)).json();
  assert.equal(visible[0].hint, adminLevels[0].hint);
  assert.equal(visible[1].hint, null);

  const readPersistedHints = () => JSON.parse(execFileSync(process.execPath, ["-e", `
    const { server } = require(${JSON.stringify(require.resolve("../server"))});
    server.listen(0, "127.0.0.1", async () => {
      const response = await fetch("http://127.0.0.1:" + server.address().port + "/api/levels/hints");
      console.log(JSON.stringify(await response.json()));
      server.close();
    });
  `], { encoding: "utf8", timeout: 5000 }));
  assert.deepEqual(readPersistedHints(), hints);

  assert.equal((await enable("level1", false)).status, 200);
  assert.equal((await enable("level2", false)).status, 200);
  assert.deepEqual(await (await fetch(`${base}/api/levels/hints`)).json(), {});
  assert.deepEqual(readPersistedHints(), {});
  assert.equal((await fetch(`${base}/admin`)).status, 200);
});
