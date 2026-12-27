"use strict";

const API_BASE = "http://127.0.0.1:48291";
const HEALTH_LABELS = { checking: "Checking", online: "Connected", offline: "Offline" };

const els = {
  healthPill: document.getElementById("health-pill"),
  healthLabel: document.getElementById("health-label"),
  offlineBanner: document.getElementById("offline-banner"),
  startCmd: document.getElementById("start-cmd"),
  copyCmdBtn: document.getElementById("copy-cmd-btn"),
  retryBtn: document.getElementById("retry-btn"),
  errorBanner: document.getElementById("error-banner"),
  errorText: document.getElementById("error-text"),
  dismissErrorBtn: document.getElementById("dismiss-error-btn"),
  activeCast: document.getElementById("active-cast"),
  activeState: document.getElementById("active-state"),
  activeTitle: document.getElementById("active-title"),
  activeStats: document.getElementById("active-stats"),
  showBtn: document.getElementById("show-btn"),
  stopBtn: document.getElementById("stop-btn"),
  rescanStreamsBtn: document.getElementById("rescan-streams-btn"),
  clearStreamsBtn: document.getElementById("clear-streams-btn"),
  streamList: document.getElementById("stream-list"),
  streamEmpty: document.getElementById("stream-empty"),
  streamRow: document.getElementById("stream-row"),
  optStartTime: document.getElementById("opt-start-time"),
  currentTimeBadge: document.getElementById("current-time-badge"),
  optPauseTab: document.getElementById("opt-pause-tab"),
  ytdlpBtn: document.getElementById("ytdlp-btn"),
  manualForm: document.getElementById("manual-form"),
  manualUrl: document.getElementById("manual-url"),
  manualMode: document.getElementById("manual-mode"),
  manualCastBtn: document.getElementById("manual-cast-btn"),
};

let activeTab = null;
let bridgeOnline = false;
let casting = false;
let tabCurrentTime = 0;
let tabUserAgent = "";
// Last backend error already surfaced, so polling can't reopen a dismissed banner.
let lastStatusError = "";

function isHttpUrl(url) {
  return /^https?:\/\//i.test(url || "");
}

// Skips no-op writes so live regions aren't re-announced on every poll.
function setText(el, text) {
  if (el.textContent !== text) el.textContent = text;
}

function showError(msg) {
  setText(els.errorText, msg || "");
  els.errorBanner.classList.toggle("hidden", !msg);
}

function formatTime(seconds) {
  const s = Math.max(0, Math.floor(seconds || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
  }
  return `${m}:${String(rem).padStart(2, "0")}`;
}

function formatBytes(bytes) {
  const n = Number(bytes || 0);
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  return `${(n / 1024 ** 3).toFixed(2)} GB`;
}

function describeStream(stream) {
  let parsed;
  try {
    parsed = new URL(stream.url);
  } catch {
    return { name: stream.url, detail: "" };
  }

  let path = parsed.pathname;
  try {
    path = decodeURIComponent(path);
  } catch {
    // Malformed escapes: show the raw path.
  }
  const segments = path.split("/").filter(Boolean);
  const file = segments.at(-1) || parsed.hostname;
  const parent = segments.at(-2) || "";
  // Names like index.m3u8 say nothing on their own, so add a short parent folder.
  const isGeneric = /^(index|master|manifest|playlist|video|stream)\.\w+$/i.test(file);
  const name = isGeneric && parent && parent.length <= 24 ? `${parent}/${file}` : file;

  const size = path.match(/(?<![a-z0-9])(?:\d{3,4}x(\d{3,4})|(\d{3,4})p(?:\d{2})?)(?![a-z0-9])/i);
  const quality = size ? `${size[1] || size[2]}p` : "";

  // background.js also scores index/playlist files as masters, which is only a
  // ranking guess. Label a playlist here only when its URL really says so.
  const tags = [];
  if (stream.label === "HLS" && /master/i.test(file)) {
    tags.push("Master");
  } else {
    if (stream.label === "HLS" && (quality || /chunklist|variant/i.test(file))) {
      tags.push("Variant");
    }
    if (quality) tags.push(quality);
  }
  return { name, detail: [...tags, parsed.hostname].join(" · ") };
}

async function apiRequest(path, options = {}) {
  const resp = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });
  let data = {};
  try {
    data = await resp.json();
  } catch {
    data = {};
  }
  if (!resp.ok) {
    throw new Error(data.error || `HTTP ${resp.status}`);
  }
  return data;
}

async function loadPrefs() {
  const prefs = await chrome.storage.local.get([
    "startAtCurrentTime",
    "pauseTabOnCast",
  ]);
  if (typeof prefs.startAtCurrentTime === "boolean") {
    els.optStartTime.checked = prefs.startAtCurrentTime;
  }
  if (typeof prefs.pauseTabOnCast === "boolean") {
    els.optPauseTab.checked = prefs.pauseTabOnCast;
  }
}

async function savePref(key, value) {
  await chrome.storage.local.set({ [key]: value });
}

function setHealth(state) {
  bridgeOnline = state === "online";
  els.healthPill.dataset.state = state;
  setText(els.healthLabel, HEALTH_LABELS[state]);
  // While checking, leave the offline card as it is so Retry doesn't make it flash.
  if (state !== "checking") {
    els.offlineBanner.classList.toggle("hidden", bridgeOnline);
  }
  if (state === "offline") {
    els.activeCast.classList.add("hidden");
  }
  updateControls();
}

function updateControls() {
  const disabled = !bridgeOnline || casting;
  els.ytdlpBtn.disabled = disabled || !isHttpUrl(activeTab?.url);
  els.manualCastBtn.disabled = disabled;
  for (const btn of els.streamList.querySelectorAll(".stream-cast-btn")) {
    btn.disabled = disabled;
  }
  // Rebuilding the list mid-cast would drop the row that shows the spinner.
  els.rescanStreamsBtn.disabled = casting;
  els.clearStreamsBtn.disabled = casting || !els.streamList.children.length;
}

function setBusy(btn, busy) {
  btn.classList.toggle("is-busy", busy);
  btn.setAttribute("aria-busy", String(busy));
  if (btn.dataset.busyLabel) {
    const label = btn.querySelector(".btn-label");
    btn.dataset.idleLabel ??= label.textContent;
    label.textContent = busy ? btn.dataset.busyLabel : btn.dataset.idleLabel;
  }
}

async function copyWithFeedback(btn, text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    showError("Couldn’t copy to the clipboard.");
    return;
  }
  btn.dataset.idleLabelText ??= btn.getAttribute("aria-label");
  btn.classList.add("is-copied");
  btn.setAttribute("aria-label", "Copied");
  clearTimeout(btn.copyTimer);
  btn.copyTimer = setTimeout(() => {
    btn.classList.remove("is-copied");
    btn.setAttribute("aria-label", btn.dataset.idleLabelText);
  }, 1500);
}

function renderStatus(status) {
  const state = status?.state || "idle";

  const error = state === "error" ? status.error || "AirPlay playback error." : "";
  if (error !== lastStatusError) {
    if (error || els.errorText.textContent === lastStatusError) showError(error);
    lastStatusError = error;
  }

  if (state === "idle" || state === "error") {
    els.activeCast.classList.add("hidden");
    return;
  }

  const playing = state === "playing";
  const hits = status.hit_count || 0;
  els.activeCast.dataset.state = playing ? "playing" : "awaiting_route";
  setText(
    els.activeState,
    playing ? "AirPlaying on Apple TV" : "Select TV in Beam window"
  );
  setText(els.activeTitle, status.title || "Stream");
  els.activeTitle.title = status.title || "";
  setText(
    els.activeStats,
    `${hits.toLocaleString()} ${hits === 1 ? "request" : "requests"} · ${formatBytes(
      status.bytes_served
    )}`
  );
  // Until a TV is picked, Show is the next step, so it gets the emphasis.
  els.showBtn.classList.toggle("btn-primary", !playing);
  els.showBtn.classList.toggle("btn-secondary", playing);
  els.activeCast.classList.remove("hidden");
}

function renderStreams(list) {
  els.streamList.replaceChildren(
    ...list.map((stream, i) => {
      const row = els.streamRow.content.firstElementChild.cloneNode(true);
      // background.js sorts best first; with a single stream there's nothing to recommend.
      const recommended = i === 0 && list.length > 1;
      const { name, detail } = describeStream(stream);

      row.classList.toggle("is-recommended", recommended);
      row.querySelector(".format-badge").textContent = stream.label || "Stream";
      row.querySelector(".stream-name").textContent = name;
      row.querySelector(".stream-detail").textContent = recommended
        ? `Recommended · ${detail}`
        : detail;
      row.querySelector(".stream-meta").title = stream.url;

      const copyBtn = row.querySelector(".stream-copy-btn");
      copyBtn.addEventListener("click", () => copyWithFeedback(copyBtn, stream.url));

      const castBtn = row.querySelector(".stream-cast-btn");
      castBtn.classList.add(i === 0 ? "btn-primary" : "btn-tinted");
      castBtn.setAttribute("aria-label", `AirPlay ${name}`);
      castBtn.addEventListener("click", () => {
        handleCast(castBtn, {
          url: stream.url,
          mode: stream.mode || "auto",
          headers: stream.headers || {},
          title: activeTab?.title || name,
        });
      });
      return row;
    })
  );
  els.streamList.classList.toggle("hidden", !list.length);
  els.streamEmpty.classList.toggle("hidden", list.length > 0);
  updateControls();
}

async function fetchTabStreams() {
  if (!activeTab) return;
  try {
    const resp = await chrome.runtime.sendMessage({
      type: "GET_TAB_STREAMS",
      tabId: activeTab.id,
    });
    if (resp && resp.ok) {
      tabCurrentTime = resp.currentTime || 0;
      tabUserAgent = resp.userAgent || navigator.userAgent;
      els.currentTimeBadge.textContent = formatTime(tabCurrentTime);
      els.currentTimeBadge.classList.toggle("hidden", tabCurrentTime <= 1);
      renderStreams(resp.streams || []);
    }
  } catch {
    renderStreams([]);
  }
}

// Also runs while offline, so the popup reconnects once the app is launched.
async function pollStatus() {
  try {
    const status = await apiRequest("/api/status");
    if (!bridgeOnline) setHealth("online");
    renderStatus(status);
  } catch {
    setHealth("offline");
  }
}

async function enrichHeaders(url, baseHeaders) {
  const headers = { ...(baseHeaders || {}) };
  if (!headers.Cookie) {
    try {
      const resp = await chrome.runtime.sendMessage({
        type: "GET_COOKIES_FOR_URL",
        url,
      });
      if (resp && resp.ok && resp.cookie) {
        headers.Cookie = resp.cookie;
      }
    } catch {
      // Ignore cookie fallback errors.
    }
  }
  if (!headers.Referer && isHttpUrl(activeTab?.url)) {
    headers.Referer = activeTab.url;
  }
  if (!headers["User-Agent"] && (tabUserAgent || navigator.userAgent)) {
    headers["User-Agent"] = tabUserAgent || navigator.userAgent;
  }
  return headers;
}

async function handleCast(btn, { url, mode, headers, title }) {
  if (casting) return;
  casting = true;
  showError("");
  setBusy(btn, true);
  updateControls();

  try {
    const finalHeaders = await enrichHeaders(url, headers);
    const position =
      els.optStartTime.checked && tabCurrentTime > 1 ? Math.floor(tabCurrentTime) : 0;
    const res = await apiRequest("/api/cast", {
      method: "POST",
      body: JSON.stringify({
        url,
        mode,
        headers: finalHeaders,
        title,
        position,
      }),
    });

    if (res.state === "error") {
      showError(res.error || "Failed to start AirPlay.");
      return;
    }

    if (els.optPauseTab.checked && activeTab) {
      chrome.runtime
        .sendMessage({ type: "PAUSE_TAB_VIDEO", tabId: activeTab.id })
        .catch(() => {});
    }

    await pollStatus();
  } catch (err) {
    showError(`Cast failed: ${err.message}`);
  } finally {
    casting = false;
    setBusy(btn, false);
    updateControls();
  }
}

async function connect() {
  showError("");
  setHealth("checking");
  setBusy(els.retryBtn, true);
  els.retryBtn.disabled = true;
  try {
    await apiRequest("/api/health");
    await pollStatus();
  } catch {
    setHealth("offline");
  } finally {
    setBusy(els.retryBtn, false);
    els.retryBtn.disabled = false;
  }
}

els.copyCmdBtn.addEventListener("click", () => {
  copyWithFeedback(els.copyCmdBtn, els.startCmd.textContent.trim());
});

els.retryBtn.addEventListener("click", connect);

els.dismissErrorBtn.addEventListener("click", () => showError(""));

els.showBtn.addEventListener("click", async () => {
  await apiRequest("/api/show", { method: "POST", body: "{}" }).catch(() => {});
});

els.stopBtn.addEventListener("click", async () => {
  els.stopBtn.disabled = true;
  try {
    await apiRequest("/api/stop", { method: "POST", body: "{}" });
    await pollStatus();
  } catch (err) {
    showError(`Stop failed: ${err.message}`);
  } finally {
    els.stopBtn.disabled = false;
  }
});

els.rescanStreamsBtn.addEventListener("click", () => {
  // A rescan usually finishes instantly; one turn of the icon confirms the click.
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
    els.rescanStreamsBtn
      .querySelector(".icon")
      .animate({ rotate: ["0deg", "360deg"] }, { duration: 500, easing: "ease-out" });
  }
  fetchTabStreams();
});

els.clearStreamsBtn.addEventListener("click", async () => {
  if (!activeTab) return;
  await chrome.runtime.sendMessage({
    type: "CLEAR_TAB_STREAMS",
    tabId: activeTab.id,
  });
  renderStreams([]);
});

els.optStartTime.addEventListener("change", () => {
  savePref("startAtCurrentTime", els.optStartTime.checked);
});

els.optPauseTab.addEventListener("change", () => {
  savePref("pauseTabOnCast", els.optPauseTab.checked);
});

els.ytdlpBtn.addEventListener("click", () => {
  handleCast(els.ytdlpBtn, {
    url: activeTab.url,
    mode: "ytdlp",
    headers: {},
    title: activeTab.title || activeTab.url,
  });
});

els.manualForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const url = els.manualUrl.value.trim();
  if (!isHttpUrl(url)) {
    showError("Enter a valid http:// or https:// stream URL.");
    els.manualUrl.focus();
    return;
  }
  handleCast(els.manualCastBtn, {
    url,
    mode: els.manualMode.value,
    headers: {},
    title: url,
  });
});

(async () => {
  updateControls();
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  activeTab = tabs[0] || null;
  setInterval(pollStatus, 2000);
  await Promise.all([loadPrefs(), fetchTabStreams(), connect()]);
})();
