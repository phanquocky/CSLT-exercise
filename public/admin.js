"use strict";

const $ = (selector) => document.querySelector(selector);
const TOKEN_KEY = "ctf_admin_token";
const DIFFICULTY_LABELS = { easy: "Dễ", medium: "Trung bình", hard: "Khó", insane: "Siêu khó" };

function toast(message) {
  const element = $("#toast");
  element.textContent = message;
  element.classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => element.classList.remove("show"), 2200);
}

async function adminRequest(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: { ...options.headers, "X-Admin-Token": sessionStorage.getItem(TOKEN_KEY) || "" }
  });
  const data = await response.json();
  if (!response.ok) {
    const error = new Error(data.error || "Yêu cầu thất bại.");
    error.status = response.status;
    throw error;
  }
  return data;
}

function showLogin(message = "") {
  sessionStorage.removeItem(TOKEN_KEY);
  $("#login-panel").classList.remove("hidden");
  $("#hint-panel").classList.add("hidden");
  $("#login-error").textContent = message;
}

function renderLevels(levels) {
  const container = $("#admin-levels");
  container.textContent = "";
  levels.forEach((level, index) => {
    const row = document.createElement("article");
    row.className = "admin-level" + (level.hintEnabled ? " enabled" : "");

    const number = document.createElement("span");
    number.className = "level-index";
    number.textContent = String(index + 1).padStart(2, "0");

    const body = document.createElement("div");
    const title = document.createElement("h2");
    title.textContent = level.title;
    if (level.difficulty) {
      const badge = document.createElement("span");
      badge.className = `difficulty difficulty-${level.difficulty}`;
      badge.textContent = DIFFICULTY_LABELS[level.difficulty];
      title.append(badge);
    }
    const hint = document.createElement("p");
    hint.textContent = level.hint || "(Level này chưa có gợi ý.)";
    body.append(title, hint);

    const button = document.createElement("button");
    button.type = "button";
    button.className = "toggle-button" + (level.hintEnabled ? " on" : "");
    button.textContent = level.hintEnabled ? "Đang bật · Tắt" : "Bật gợi ý";
    button.disabled = !level.hint;
    button.addEventListener("click", () => setHint(level, !level.hintEnabled, button));

    row.append(number, body, button);
    container.append(row);
  });
}

async function loadLevels() {
  try {
    renderLevels(await adminRequest("/api/admin/levels"));
    $("#login-panel").classList.add("hidden");
    $("#hint-panel").classList.remove("hidden");
  } catch (error) {
    showLogin(error.message);
  }
}

async function setHint(level, enabled, button) {
  if (button) button.disabled = true;
  try {
    const levels = await adminRequest(`/api/admin/levels/${level.id}/hint`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled })
    });
    renderLevels(levels);
    toast(`${enabled ? "Đã bật" : "Đã tắt"} gợi ý: ${level.title}`);
    return levels;
  } catch (error) {
    if (error.status === 401) return showLogin(error.message);
    toast(error.message);
    if (button) button.disabled = false;
  }
}

$("#login-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  $("#login-button").disabled = true;
  sessionStorage.setItem(TOKEN_KEY, $("#token").value.trim());
  $("#token").value = "";
  await loadLevels();
  $("#login-button").disabled = false;
});

$("#logout").addEventListener("click", () => showLogin());

$("#disable-all").addEventListener("click", async () => {
  const levels = await adminRequest("/api/admin/levels").catch(() => []);
  for (const level of levels.filter((item) => item.hintEnabled)) {
    await setHint(level, false);
  }
  toast("Đã tắt tất cả gợi ý.");
});

if (sessionStorage.getItem(TOKEN_KEY)) loadLevels();
