"use strict";

const HEADER_ALLOWLIST = new Set([
  "cookie",
  "referer",
  "origin",
  "user-agent",
  "authorization",
  "accept-language",
]);

const HEADER_CANONICAL = {
  cookie: "Cookie",
  referer: "Referer",
  origin: "Origin",
  "user-agent": "User-Agent",
  authorization: "Authorization",
  "accept-language": "Accept-Language",
};

const MAX_STREAMS_PER_TAB = 25;
const REQUEST_CACHE_TTL_MS = 30000;
const MIN_MP4_CONTENT_LENGTH = 200000;

const requestCache = new Map();
const tabTopUrls = new Map();

function pruneRequestCache() {
  const cutoff = Date.now() - REQUEST_CACHE_TTL_MS;
  for (const [reqId, entry] of requestCache.entries()) {
    if (entry.ts < cutoff) {
      requestCache.delete(reqId);
    }
  }
}

function isIgnoredUrl(url) {
  if (!url || !/^https?:\/\//i.test(url)) {
    return true;
  }
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    if (
      host === "127.0.0.1" ||
      host === "localhost" ||
      host === "::1" ||
      host === "[::1]"
    ) {
      return true;
    }
    const lowerPath = parsed.pathname.toLowerCase();
    if (
      lowerPath.endsWith(".ts") ||
      lowerPath.endsWith(".m4s") ||
      lowerPath.endsWith(".vtt") ||
      lowerPath.endsWith(".srt") ||
      lowerPath.endsWith(".key") ||
      lowerPath.endsWith(".jpg") ||
      lowerPath.endsWith(".jpeg") ||
      lowerPath.endsWith(".png") ||
      lowerPath.endsWith(".webp") ||
      lowerPath.endsWith(".css") ||
      lowerPath.endsWith(".js")
    ) {
      return true;
    }
    return false;
  } catch {
    return true;
  }
}

function extractRequestHeaders(rawHeaders) {
  const clean = {};
  if (!Array.isArray(rawHeaders)) {
    return clean;
  }
  for (const h of rawHeaders) {
    if (!h || !h.name || typeof h.value !== "string") {
      continue;
    }
    const lower = h.name.toLowerCase();
    if (HEADER_ALLOWLIST.has(lower) && h.value.trim()) {
      clean[HEADER_CANONICAL[lower]] = h.value.replace(/[\r\n]/g, "").trim();
    }
  }
  return clean;
}

function classifyByUrl(url) {
  let pathname = "";
  try {
    pathname = new URL(url).pathname.toLowerCase();
  } catch {
    return null;
  }
  if (pathname.endsWith(".m3u8")) {
    const isMaster = /master|index|manifest|playlist/.test(pathname);
    return isMaster
      ? { kind: "hls-master", mode: "hls", label: "HLS", score: 100 }
      : { kind: "hls", mode: "hls", label: "HLS", score: 80 };
  }
  if (pathname.endsWith(".mpd")) {
    return { kind: "dash", mode: "remux", label: "DASH", score: 40 };
  }
  if (
    pathname.endsWith(".mp4") ||
    pathname.endsWith(".m4v") ||
    pathname.endsWith(".mov")
  ) {
    return { kind: "mp4", mode: "direct", label: "MP4", score: 60 };
  }
  return null;
}

function classifyByContentType(url, contentType, contentLength) {
  const ct = (contentType || "").toLowerCase();
  if (ct.includes("mpegurl")) {
    let pathname = "";
    try {
      pathname = new URL(url).pathname.toLowerCase();
    } catch {
      pathname = "";
    }
    const isMaster = /master|index|manifest|playlist/.test(pathname);
    return isMaster
      ? { kind: "hls-master", mode: "hls", label: "HLS", score: 100 }
      : { kind: "hls", mode: "hls", label: "HLS", score: 80 };
  }
  if (ct.includes("dash+xml")) {
    return { kind: "dash", mode: "remux", label: "DASH", score: 40 };
  }
  if (ct.includes("video/mp4") || ct.includes("video/quicktime")) {
    if (
      typeof contentLength === "number" &&
      !Number.isNaN(contentLength) &&
      contentLength > 0 &&
      contentLength < MIN_MP4_CONTENT_LENGTH
    ) {
      return null;
    }
    return { kind: "mp4", mode: "direct", label: "MP4", score: 60 };
  }
  return null;
}

function storageKey(tabId) {
  return `tab_streams_${tabId}`;
}

async function getTabStreamList(tabId) {
  const key = storageKey(tabId);
  const res = await chrome.storage.session.get(key);
  return Array.isArray(res[key]) ? res[key] : [];
}

async function setBadge(tabId, count) {
  try {
    if (count > 0) {
      await chrome.action.setBadgeText({ tabId, text: String(count) });
      await chrome.action.setBadgeBackgroundColor({ tabId, color: "#0A84FF" });
    } else {
      await chrome.action.setBadgeText({ tabId, text: "" });
    }
  } catch {
    // Tab may have closed between capture and badge update.
  }
}

let writeQueue = Promise.resolve();

function recordStream(tabId, url, info, headers) {
  if (typeof tabId !== "number" || tabId < 0 || isIgnoredUrl(url)) {
    return;
  }
  writeQueue = writeQueue
    .then(async () => {
      const list = await getTabStreamList(tabId);
      const now = Date.now();
      const idx = list.findIndex((item) => item.url === url);
      if (idx >= 0) {
        const existing = list[idx];
        existing.headers = { ...existing.headers, ...headers };
        if (info.score > existing.score) {
          existing.kind = info.kind;
          existing.mode = info.mode;
          existing.label = info.label;
          existing.score = info.score;
        }
        existing.ts = now;
      } else {
        list.push({
          url,
          kind: info.kind,
          mode: info.mode,
          label: info.label,
          score: info.score,
          headers: { ...headers },
          ts: now,
        });
      }

      list.sort((a, b) => b.score - a.score || b.ts - a.ts);
      const trimmed = list.slice(0, MAX_STREAMS_PER_TAB);
      await chrome.storage.session.set({ [storageKey(tabId)]: trimmed });
      await setBadge(tabId, trimmed.length);
    })
    .catch(() => {});
}

async function clearTabStreams(tabId) {
  if (typeof tabId !== "number" || tabId < 0) {
    return;
  }
  await chrome.storage.session.remove(storageKey(tabId));
  await setBadge(tabId, 0);
}

chrome.webRequest.onBeforeSendHeaders.addListener(
  (details) => {
    if (details.tabId < 0 || isIgnoredUrl(details.url)) {
      return;
    }
    pruneRequestCache();
    const headers = extractRequestHeaders(details.requestHeaders);
    requestCache.set(details.requestId, {
      url: details.url,
      headers,
      tabId: details.tabId,
      ts: Date.now(),
    });
    const info = classifyByUrl(details.url);
    if (info) {
      recordStream(details.tabId, details.url, info, headers);
    }
  },
  { urls: ["<all_urls>"] },
  ["requestHeaders", "extraHeaders"]
);

chrome.webRequest.onHeadersReceived.addListener(
  (details) => {
    if (details.tabId < 0 || isIgnoredUrl(details.url)) {
      return;
    }
    const cached = requestCache.get(details.requestId);
    const headers = cached ? cached.headers : {};
    let contentType = "";
    let contentLength = null;
    if (Array.isArray(details.responseHeaders)) {
      for (const h of details.responseHeaders) {
        if (!h || !h.name || typeof h.value !== "string") {
          continue;
        }
        const lower = h.name.toLowerCase();
        if (lower === "content-type") {
          contentType = h.value;
        } else if (lower === "content-length") {
          const parsed = Number.parseInt(h.value, 10);
          if (!Number.isNaN(parsed)) {
            contentLength = parsed;
          }
        }
      }
    }
    const info = classifyByContentType(details.url, contentType, contentLength);
    if (info) {
      recordStream(details.tabId, details.url, info, headers);
    }
  },
  { urls: ["<all_urls>"] },
  ["responseHeaders"]
);

chrome.tabs.onRemoved.addListener((tabId) => {
  tabTopUrls.delete(tabId);
  clearTabStreams(tabId).catch(() => {});
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.url) {
    const prev = tabTopUrls.get(tabId);
    tabTopUrls.set(tabId, changeInfo.url);
    if (prev && prev !== changeInfo.url) {
      clearTabStreams(tabId).catch(() => {});
    }
  }
});

async function inspectTabVideos(tabId) {
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId, allFrames: true },
      func: () => {
        const videos = [];
        for (const el of document.querySelectorAll("video")) {
          const src = el.currentSrc || el.getAttribute("src") || "";
          const isHttp = /^https?:\/\//i.test(src);
          videos.push({
            src: isHttp ? src : "",
            currentTime: Number.isFinite(el.currentTime) ? el.currentTime : 0,
            duration: Number.isFinite(el.duration) ? el.duration : 0,
            paused: Boolean(el.paused),
            readyState: el.readyState || 0,
          });
        }
        return { videos, pageUrl: location.href, userAgent: navigator.userAgent };
      },
    });

    const videos = [];
    let userAgent = "";
    for (const frame of results || []) {
      if (!frame || !frame.result) {
        continue;
      }
      if (!userAgent && frame.result.userAgent) {
        userAgent = frame.result.userAgent;
      }
      if (Array.isArray(frame.result.videos)) {
        for (const v of frame.result.videos) {
          videos.push({ ...v, frameUrl: frame.result.pageUrl || "" });
        }
      }
    }
    return { videos, userAgent };
  } catch {
    return { videos: [], userAgent: "" };
  }
}

async function pauseTabVideos(tabId) {
  try {
    await chrome.scripting.executeScript({
      target: { tabId, allFrames: true },
      func: () => {
        let pausedCount = 0;
        for (const el of document.querySelectorAll("video")) {
          if (!el.paused) {
            try {
              el.pause();
              pausedCount += 1;
            } catch {
              // Ignore media element pause errors.
            }
          }
        }
        return pausedCount;
      },
    });
    return true;
  } catch {
    return false;
  }
}

async function getCookiesHeaderForUrl(url) {
  if (!url || !/^https?:\/\//i.test(url)) {
    return "";
  }
  try {
    const cookies = await chrome.cookies.getAll({ url });
    if (!Array.isArray(cookies) || cookies.length === 0) {
      return "";
    }
    return cookies.map((c) => `${c.name}=${c.value}`).join("; ");
  } catch {
    return "";
  }
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || typeof message.type !== "string") {
    return false;
  }

  (async () => {
    switch (message.type) {
      case "GET_TAB_STREAMS": {
        const tabId = message.tabId;
        const streams = await getTabStreamList(tabId);
        const videoInfo = await inspectTabVideos(tabId);
        const merged = [...streams];

        for (const v of videoInfo.videos) {
          if (v.src && !isIgnoredUrl(v.src)) {
            if (!merged.some((s) => s.url === v.src)) {
              const info = classifyByUrl(v.src) || {
                kind: "mp4",
                mode: "direct",
                label: "VIDEO",
                score: 50,
              };
              merged.push({
                url: v.src,
                kind: info.kind,
                mode: info.mode,
                label: info.label,
                score: info.score,
                headers: v.frameUrl ? { Referer: v.frameUrl } : {},
                ts: Date.now(),
              });
            }
          }
        }

        merged.sort((a, b) => b.score - a.score || b.ts - a.ts);
        let bestVideoTime = 0;
        let hasPlayingVideo = false;
        const sortedVideos = [...videoInfo.videos].sort(
          (a, b) =>
            Number(!b.paused) - Number(!a.paused) ||
            (b.duration || 0) - (a.duration || 0)
        );
        if (sortedVideos.length > 0) {
          const best = sortedVideos[0];
          bestVideoTime =
            Number.isFinite(best.duration) && best.duration > 0
              ? best.currentTime || 0
              : 0;
          hasPlayingVideo = !best.paused;
        }
        sendResponse({
          ok: true,
          streams: merged,
          currentTime: bestVideoTime,
          hasPlayingVideo,
          userAgent: videoInfo.userAgent,
        });
        break;
      }

      case "GET_COOKIES_FOR_URL": {
        const cookieHeader = await getCookiesHeaderForUrl(message.url);
        sendResponse({ ok: true, cookie: cookieHeader });
        break;
      }

      case "PAUSE_TAB_VIDEO": {
        const ok = await pauseTabVideos(message.tabId);
        sendResponse({ ok });
        break;
      }

      case "CLEAR_TAB_STREAMS": {
        await clearTabStreams(message.tabId);
        sendResponse({ ok: true });
        break;
      }

      default:
        sendResponse({ ok: false, error: `Unknown message type: ${message.type}` });
    }
  })().catch((err) => {
    sendResponse({ ok: false, error: String(err) });
  });

  return true;
});
