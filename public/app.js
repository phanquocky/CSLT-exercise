"use strict";

const state = { levels: [], current: null, mode: "manual", running: false };
const $ = (selector) => document.querySelector(selector);
const DIFFICULTY_LABELS = { easy: "Dễ", medium: "Trung bình", hard: "Khó", insane: "Siêu khó" };
const HINT_POLL_MS = 5_000;
const pendingHintNotices = new Set();
let refreshingHints = false;

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
}

function highlight(source) {
  const tokens = /(?<comment>\/\/[^\r\n]*|\/\*[\s\S]*?\*\/)|(?<str>"(?:\\[\s\S]|[^"\\\r\n])*"|'(?:\\[\s\S]|[^'\\\r\n])*')|(?<kw>\b(?:include|define|int|char|void|static|if|else|return|const|struct|while|for|do|break|continue|switch|case|unsigned|signed|long|short|sizeof|size_t|uint8_t|uint16_t|uint32_t|FILE|NULL)\b)|(?<num>\b\d+\b)/g;
  let html = "";
  let end = 0;

  for (const match of source.matchAll(tokens)) {
    const kind = Object.keys(match.groups).find((name) => match.groups[name] !== undefined);
    html += escapeHtml(source.slice(end, match.index));
    html += '<span class="' + kind + '">' + escapeHtml(match[0]) + "</span>";
    end = match.index + match[0].length;
  }

  return html + escapeHtml(source.slice(end));
}

function toast(message, duration = 1800) {
  const element = $("#toast");
  element.textContent = message;
  element.classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => element.classList.remove("show"), duration);
}

function shortTitle(level) {
  return level.title.replace(/^Level \d+\s*[\u2014-]\s*/, "");
}

function showHint(level) {
  const visible = Boolean(level && !level.locked && level.hint);
  $("#hint-box").hidden = !visible;
  $("#hint-text").textContent = visible ? level.hint : "";
}

function updateHintNotice(opened = []) {
  for (const level of opened) pendingHintNotices.add(level);
  for (const level of pendingHintNotices) {
    if (level.locked || !level.hint) pendingHintNotices.delete(level);
  }

  const notice = $("#hint-notice");
  if (!pendingHintNotices.size) {
    if (notice.open) notice.close();
    return;
  }
  $("#hint-notice-levels").textContent = [...pendingHintNotices].map(shortTitle).join(", ");
  if (!notice.open) notice.showModal();
}

function dismissHintNotice() {
  pendingHintNotices.clear();
  $("#hint-notice").close();
}

async function request(url, options) {
  let response;
  try {
    response = await fetch(url, options);
  } catch (error) {
    if (error instanceof TypeError) {
      throw new Error("Không kết nối được với máy chủ CTF. Hãy tải lại trang hoặc báo cho giảng viên.", { cause: error });
    }
    throw error;
  }
  const data = await response.json();
  if (!response.ok) {
    const error = new Error(data.error || "Yêu cầu thất bại.");
    error.status = response.status;
    error.details = data.details;
    throw error;
  }
  return data;
}

function renderLevelList() {
  const list = $("#level-list");
  list.textContent = "";
  let group = null;
  state.levels.forEach((level, index) => {
    if (level.difficulty && level.difficulty !== group) {
      group = level.difficulty;
      const heading = document.createElement("p");
      heading.className = `level-group difficulty-${group}`;
      heading.textContent = DIFFICULTY_LABELS[group];
      list.append(heading);
    }
    const button = document.createElement("button");
    button.type = "button";
    button.className = `level-button${state.current?.id === level.id ? " active" : ""}`;
    button.innerHTML = `<span class="level-index">${String(index + 1).padStart(2, "0")}</span><span class="level-name">${escapeHtml(shortTitle(level))}</span>`;
    if (state.current === level) button.setAttribute("aria-current", "true");
    if (level.locked) {
      const lock = document.createElement("span");
      lock.className = "level-lock";
      lock.textContent = "Đang khóa";
      button.querySelector(".level-name").append(lock);
    } else if (level.hint) {
      const hint = document.createElement("span");
      hint.className = "level-hint";
      hint.textContent = "Đã có gợi ý";
      button.querySelector(".level-name").append(hint);
    }
    button.addEventListener("click", () => selectLevel(level));
    list.append(button);
  });
}

async function selectLevel(level) {
  const previous = state.current;
  if (previous && previous !== level && !previous.locked) {
    previous.draft = {
      input: $("#challenge-input").value,
      code: $("#generator-code").value,
      language: $("#language").value,
      mode: state.mode
    };
  }
  state.current = level;
  history.replaceState(null, "", "#" + level.id);
  renderLevelList();
  $("#challenge-title").textContent = level.title;
  const difficulty = $("#difficulty");
  difficulty.hidden = !level.difficulty;
  difficulty.className = `difficulty difficulty-${level.difficulty}`;
  difficulty.textContent = DIFFICULTY_LABELS[level.difficulty] ?? "";
  $("#challenge-summary").textContent = level.summary;
  showHint(level);
  $("#source-heading").textContent = level.sourceFile;
  $("#concepts").innerHTML = level.concepts.map((item) => `<span class="concept">${escapeHtml(item)}</span>`).join("");
  $("#challenge-panels").classList.toggle("hidden", level.locked);
  $("#unlock-panel").classList.toggle("hidden", !level.locked);
  $("#unlock-error").textContent = "";
  $("#unlock-flag").value = "";
  if (level.locked) {
    const prerequisite = state.levels.find((item) => item.id === level.requiresFlagFrom);
    $("#unlock-label").textContent = "Nhập flag của " + prerequisite.title;
    return;
  }

  $("#generator-tab").hidden = !level.generatorEnabled;
  $("#challenge-input").value = level.draft?.input ?? "";
  $("#generator-code").value = level.draft?.code ?? $("#generator-code").defaultValue;
  $("#language").value = level.draft?.language ?? "cpp";
  setMode(level.generatorEnabled ? level.draft?.mode ?? "manual" : "manual");
  showOutput(level.result?.output ?? "Kết quả chương trình sẽ hiện ở đây.", level.result?.isError);
  $("#runtime").textContent = level.result?.runtime ?? "Chưa chạy";
  $("#source-code").textContent = "Đang tải source code…";
  try {
    const data = await request(level.sourceUrl);
    if (state.current === level) $("#source-code").innerHTML = highlight(data.source);
  } catch (error) {
    if (state.current !== level) return;
    if (error.status === 403) {
      level.locked = true;
      updateHintNotice();
      return selectLevel(level);
    }
    $("#source-code").textContent = error.message;
  }
}

async function unlockLevel(event) {
  event.preventDefault();
  const level = state.current;
  const button = $("#unlock-button");
  if (!level?.locked || button.disabled) return;

  button.disabled = true;
  $("#unlock-error").textContent = "";
  try {
    await request(`/api/levels/${level.id}/unlock`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ flag: $("#unlock-flag").value })
    });
    level.locked = false;
    if (state.current === level) await selectLevel(level);
    else renderLevelList();
    refreshHints();
  } catch (error) {
    if (state.current === level) $("#unlock-error").textContent = error.message;
  } finally {
    button.disabled = false;
  }
}

function setMode(mode) {
  state.mode = mode;
  const manual = mode === "manual";
  $("#manual-tab").classList.toggle("active", manual);
  $("#manual-tab").setAttribute("aria-selected", String(manual));
  $("#generator-tab").classList.toggle("active", !manual);
  $("#generator-tab").setAttribute("aria-selected", String(!manual));
  $("#manual-panel").classList.toggle("hidden", !manual);
  $("#generator-panel").classList.toggle("hidden", manual);
}

function showOutput(content, isError = false) {
  const output = $("#output");
  output.textContent = content || "(Chương trình không in ra output)";
  output.classList.toggle("error-output", isError);
}

function setResult(level, output, runtime, isError = false) {
  level.result = { output, runtime, isError };
  if (state.current === level) {
    showOutput(output, isError);
    $("#runtime").textContent = runtime;
  }
}

async function runChallenge() {
  const level = state.current;
  if (!level || level.locked || state.running) return;
  state.running = true;
  const button = $("#run-button");
  button.disabled = true;
  button.querySelector("span").textContent = "Đang khởi tạo sandbox…";
  setResult(level, "$ Đang chạy chương trình…", "Đang chạy");

  const payload = state.mode === "manual"
    ? { mode: "manual", input: $("#challenge-input").value }
    : { mode: "generator", language: $("#language").value, code: $("#generator-code").value };

  try {
    const data = await request(`/api/levels/${level.id}/run`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    const parts = [];
    if (data.stdout) parts.push(data.stdout);
    if (data.stderr) parts.push(`[stderr]\n${data.stderr}`);
    if (data.timedOut) parts.push("[sandbox] Chương trình đã bị dừng do quá thời gian.");
    if (data.truncated) parts.push("[sandbox] Output đã bị giới hạn.");
    setResult(level, parts.join("\n"), `${data.durationMs} ms · exit ${data.exitCode ?? "-"}`, data.exitCode !== 0 || data.timedOut);
  } catch (error) {
    setResult(level, `${error.message}${error.details ? `\n\n${error.details}` : ""}`, "Thất bại", true);
    if (error.status === 403 && level.requiresFlagFrom) {
      level.locked = true;
      updateHintNotice();
      if (state.current === level) await selectLevel(level);
      else renderLevelList();
    }
  } finally {
    state.running = false;
    button.disabled = false;
    button.querySelector("span").textContent = "Chạy trong sandbox";
  }
}

async function refreshHints() {
  if (refreshingHints || document.hidden) return;
  refreshingHints = true;
  let hints;
  try {
    hints = await request("/api/levels/hints", { signal: AbortSignal.timeout(HINT_POLL_MS) });
  } catch {
    return;
  } finally {
    refreshingHints = false;
  }
  const opened = [];
  let changed = false;
  for (const level of state.levels) {
    const hint = level.locked ? null : hints[level.id] ?? null;
    if (hint !== level.hint) changed = true;
    if (hint && !level.hint) opened.push(level);
    level.hint = hint;
  }
  if (!changed) return;
  renderLevelList();
  showHint(state.current);
  updateHintNotice(opened);
}

async function init() {
  try {
    state.levels = await request("/api/levels");
    if (!state.levels.length) throw new Error("Chưa có level nào.");
    const selected = state.levels.find((level) => "#" + level.id === location.hash);
    selectLevel(selected || state.levels[0]);
    updateHintNotice(state.levels.filter((level) => !level.locked && level.hint));
    refreshHints();
    setInterval(refreshHints, HINT_POLL_MS);
    document.addEventListener("visibilitychange", refreshHints);
    window.addEventListener("online", refreshHints);
  } catch (error) {
    showOutput(error.message, true);
  }
}

$("#manual-tab").addEventListener("click", () => setMode("manual"));
$("#generator-tab").addEventListener("click", () => setMode("generator"));
$("#run-button").addEventListener("click", runChallenge);
$("#unlock-form").addEventListener("submit", unlockLevel);
$("#dismiss-hint-notice").addEventListener("click", dismissHintNotice);
$("#hint-notice").addEventListener("cancel", (event) => {
  event.preventDefault();
  dismissHintNotice();
});
$("#clear-output").addEventListener("click", () => {
  if (state.current) setResult(state.current, "Kết quả chương trình sẽ hiện ở đây.", "Chưa chạy");
});
$("#copy-code").addEventListener("click", async () => {
  await navigator.clipboard.writeText($("#source-code").textContent);
  toast("Đã sao chép source code");
});
document.addEventListener("keydown", (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
    event.preventDefault();
    runChallenge();
  }
});

init();
