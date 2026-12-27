// Captures the REAL extension/popup.{html,css,js} with made-up demo data in a throwaway headless Chrome.
//   node capture/capture.mjs            → public/popup-*.png (2x) and popup-*-hi.png (4x, same layout, for camera zooms)
// chrome.* and fetch are replaced before popup.js runs, and 48291/48292 are blocked at the network
// layer too, so a running Beam.app is never contacted.
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const EXT = join(HERE, "../../../extension");
const OUT = join(HERE, "../public");
const t0 = Date.now();
const say = (m) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s] ${m}`);

const REFERER = { Referer: "https://alpine-film.example/live" };
const DEMO = {
  tab: { id: 1, title: "Alpine Light — Live", url: "https://alpine-film.example/live" },
  currentTime: 862, // 14:22
  streams: [
    { url: "https://cdn.alpine-film.example/live/master.m3u8", kind: "hls-master", mode: "hls", label: "HLS", score: 100, headers: REFERER },
    { url: "https://media.nordic.example/coastal-doc-1080p.mp4", kind: "mp4", mode: "direct", label: "MP4", score: 60, headers: REFERER },
    { url: "https://stream.atelier.example/dash/manifest.mpd", kind: "dash", mode: "remux", label: "DASH", score: 40, headers: REFERER },
  ],
};
const IDLE = { state: "idle", title: "", hit_count: 0, bytes_served: 0, external_playback_active: false, error: null };
const PLAYING = { state: "playing", title: "Alpine Light — Live", hit_count: 184, bytes_served: 432_642_458, external_playback_active: true, error: null };

const SHOTS = [
  { name: "popup-detected", status: IDLE },
  { name: "popup-busy", status: IDLE, after: `document.querySelector(".stream-cast-btn").click()` }, // cast in flight
  { name: "popup-casting", status: PLAYING },
  { name: "popup-manual", status: IDLE, after: `
      document.querySelector("details.manual").open = true;
      document.getElementById("manual-url").value = "https://media.nordic.example/coastal-doc-1080p.mp4";` },
];

// Runs in the page before popup.js.
const inject = (demo, status) => {
  const json = (b) => new Response(JSON.stringify(b), { status: 200, headers: { "Content-Type": "application/json" } });
  window.chrome = {
    storage: { local: { get: async () => ({ startAtCurrentTime: true, pauseTabOnCast: true }), set: async () => {} } },
    tabs: { query: async () => [demo.tab] },
    runtime: { sendMessage: async (m) =>
      m.type === "GET_TAB_STREAMS" ? { ok: true, streams: demo.streams, currentTime: demo.currentTime, hasPlayingVideo: true, userAgent: navigator.userAgent }
        : m.type === "GET_COOKIES_FOR_URL" ? { ok: true, cookie: "" } : { ok: true } },
  };
  window.fetch = async (url) => {
    const path = new URL(url).pathname;
    if (path === "/api/health") return json({ ok: true, version: "1.0.0", backend: "swift", app: "Beam" });
    if (path === "/api/status") return json(status);
    if (path === "/api/cast") return new Promise(() => {});
    throw new Error("unmocked " + url);
  };
};

const TYPES = { html: "text/html", css: "text/css", js: "text/javascript", png: "image/png" };
const server = createServer(async (req, res) => {
  const p = normalize(new URL(req.url, "http://x").pathname);
  try {
    const body = await readFile(join(EXT, p));
    res.writeHead(200, { "Content-Type": TYPES[p.split(".").pop()] ?? "application/octet-stream" }).end(body);
  } catch { res.writeHead(404).end(); }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}`;
say(`serving extension/ on ${base}`);

const chrome = spawn("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", [
  "--headless=new", "--remote-debugging-port=0", `--user-data-dir=${join(HERE, "profile")}`,
  "--no-first-run", "--no-default-browser-check", "--hide-scrollbars", "about:blank",
], { stdio: ["ignore", "ignore", "pipe"] });
const wsURL = await new Promise((resolve, reject) => {
  let buf = "";
  chrome.stderr.on("data", (d) => { buf += d; const m = buf.match(/DevTools listening on (ws:\S+)/); if (m) resolve(m[1]); });
  chrome.on("exit", () => reject(new Error("Chrome exited early:\n" + buf)));
  setTimeout(() => reject(new Error("Chrome start timed out")), 20000).unref();
});
say("headless Chrome up");

try {
  const ws = new WebSocket(wsURL);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0; const pending = new Map(); const waiters = [];
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result); }
    else for (const w of waiters.splice(0)) (w.method === m.method && w.session === m.sessionId) ? w.resolve() : waiters.push(w);
  };
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    pending.set(++id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params, sessionId }));
  });

  for (const shot of SHOTS) for (const [suffix, scale] of [["", 2], ["-hi", 4]]) {
    const { targetId } = await send("Target.createTarget", { url: "about:blank" });
    const { sessionId: s } = await send("Target.attachToTarget", { targetId, flatten: true });
    await send("Page.enable", {}, s);
    await send("Network.enable", {}, s);
    await send("Network.setBlockedURLs", { urls: ["*:48291/*", "*:48292/*"] }, s);
    await send("Emulation.setDeviceMetricsOverride", { width: 384, height: 700, deviceScaleFactor: scale, mobile: false }, s);
    await send("Emulation.setEmulatedMedia", { features: [
      { name: "prefers-color-scheme", value: "light" }, { name: "prefers-reduced-motion", value: "reduce" }] }, s);
    await send("Page.addScriptToEvaluateOnNewDocument", { source: `(${inject})(${JSON.stringify(DEMO)}, ${JSON.stringify(shot.status)})` }, s);
    const loaded = new Promise((resolve) => waiters.push({ method: "Page.loadEventFired", session: s, resolve }));
    await send("Page.navigate", { url: `${base}/popup.html` }, s);
    await loaded;
    const js = async (expression) => {
      const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, s);
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
      return r.result.value;
    };
    await js(`new Promise((ok, no) => { const t = Date.now(); (function w() {
      if (document.getElementById("health-label").textContent === "Connected" && document.querySelectorAll(".stream-item").length === 3) return ok();
      if (Date.now() - t > 5000) return no(new Error("popup never became ready"));
      setTimeout(w, 50); })(); })`);
    if (shot.after) await js(`(() => { ${shot.after} })()`);
    await js(`new Promise((r) => setTimeout(r, 350))`);
    const info = JSON.parse(await js(`(() => {
      const r = document.querySelector(".app").getBoundingClientRect();
      const clipped = [...document.querySelectorAll(".app *")].filter((e) => e.offsetParent && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== "visible")
        .map((e) => (e.id || e.className) + ": " + (e.value || e.textContent).trim());
      return JSON.stringify({ x: r.x, y: r.y, width: r.width, height: Math.ceil(r.height), clipped });
    })()`));
    const { clipped, ...clip } = info;
    const { data } = await send("Page.captureScreenshot", { format: "png", clip: { ...clip, scale: 1 }, captureBeyondViewport: true }, s);
    await writeFile(join(OUT, `${shot.name}${suffix}.png`), Buffer.from(data, "base64"));
    say(`${shot.name}${suffix}.png  ${clip.width * scale}×${clip.height * scale}${clipped.length ? "  CLIPPED: " + clipped.join(" | ") : ""}`);
    await send("Target.closeTarget", { targetId });
  }
  await send("Browser.close").catch(() => {});
} finally {
  chrome.kill(); server.close();
}
process.exit(0);
