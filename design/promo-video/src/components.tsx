import React from "react";
import { Easing, Img, interpolate, random, spring, staticFile, useCurrentFrame } from "remotion";
import { BRAND } from "./brand";
import { C, FONT, tw } from "./lib";

// Beam's world, drawn in React: the demo video, Brave, the native Beam window + menu, a Mac, and a TV.
// Labels in the native pieces are copied from Sources/Beam/AppController.swift.

export const BLUE = "#0a84ff";
export const RED = "#d70015";
export const GREEN = "#1f8a3b";
export const MONO = 'ui-monospace, "SF Mono", SFMono-Regular, Menlo, monospace';
export const TITLE = "Alpine Light — Live";
export const TV_NAME = "Living Room Apple TV";
export const SHADOW = "0 40px 80px -30px rgba(20,40,80,.45), 0 0 0 1px rgba(0,0,0,.09)";

export const sp = (f: number, d: number, damping = 16, stiffness = 160) =>
  spring({ frame: f - d, fps: 30, config: { damping, stiffness } });
export const rise = (k: number, px = 30): React.CSSProperties =>
  ({ opacity: Math.min(1, Math.max(0, k * 1.4)), transform: `translateY(${(1 - k) * px}px) scale(${0.95 + 0.05 * k})` });
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** Children laid out at w×h, shown at `s`×. */
export const Scaled: React.FC<{ w: number; h: number; s: number; children: React.ReactNode; style?: React.CSSProperties }> =
  ({ w, h, s, children, style }) => (
  <div style={{ width: w * s, height: h * s, position: "relative", ...style }}>
    <div style={{ width: w, height: h, position: "absolute", left: 0, top: 0, transformOrigin: "0 0", transform: `scale(${s})` }}>{children}</div>
  </div>
);

// ── "Alpine Light": the demo video ───────────────────────────────
type Pt = [number, number];
/** Midpoint-displaced ridge line from x = -40 to 2300. */
const ridge = (seed: string, base: number, amp: number, rough: number): Pt[] => {
  let pts: Pt[] = [];
  for (let i = 0; i <= 9; i++) pts.push([-40 + i * 260, base - amp * (i % 2 ? 0.55 + 0.45 * random(seed + i) : 0.25 * random(seed + i))]);
  for (let d = 0, a = amp * rough; d < 4; d++, a *= 0.52) {
    const next: Pt[] = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const [p, q] = [pts[i], pts[i + 1]];
      next.push(p, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2 + (random(`${seed}${d}-${i}`) - 0.5) * a]);
    }
    pts = [...next, pts[pts.length - 1]];
  }
  return pts;
};
const line = (p: Pt[]) => p.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join("L");
const fillPath = (p: Pt[]) => `M${line(p)}L2300,950L-40,950Z`;
/** Sunlit faces: from each summit, down the right slope and back up a jagged inner edge. */
const facets = (p: Pt[], seed: string, depth: number) => {
  const out: string[] = [];
  for (let i = 8; i < p.length - 10; i++) {
    const y = p[i][1];
    if (p.slice(i - 8, i + 9).some((q) => q[1] < y)) continue;
    let j = i;
    while (j < p.length - 1 && j - i < 15) j++;
    const slope = p.slice(i, j);
    const end = slope[slope.length - 1];
    const back: Pt[] = [5, 4, 3, 2, 1].map((k) => {
      const t = k / 6;
      return [mix(p[i][0], end[0], t * 0.62) - (random(`${seed}${i}${k}`) - 0.3) * 26, mix(y, end[1] + depth, t) + 14];
    });
    out.push(`M${line([...slope, [end[0] - 20, end[1] + depth], ...back])}Z`);
  }
  return out.join("");
};
const LAYERS = [
  { p: ridge("far", 590, 210, 0.5), top: "#d98a94", bot: "#f3b08c", lit: "#ffd0a0", litO: 0.55, v: 1.5, depth: 70 },
  { p: ridge("peak", 650, 380, 0.42), top: "#7b4d86", bot: "#c97a8c", lit: "#ffc9a3", litO: 0.85, v: 3, depth: 130 },
  { p: ridge("mid", 690, 230, 0.5), top: "#54386f", bot: "#80507f", lit: "#d97f86", litO: 0.6, v: 5.5, depth: 90 },
  { p: ridge("near", 715, 120, 0.6), top: "#33264f", bot: "#44305f", lit: "#6d4670", litO: 0.5, v: 9, depth: 50 },
].map((l, i) => ({ ...l, d: fillPath(l.p), f: facets(l.p, "f" + i, l.depth) }));
const PINES = Array.from({ length: 46 }, (_, i) => {
  const x = -30 + i * 50 + random("px" + i) * 34, edge = Math.abs(((x % 1600) - 800) / 800);
  const h = 60 + 120 * edge * edge + random("ph" + i) * 50, w = h * 0.36, y = 905;
  let d = `M${x},${y - h}`;
  for (let k = 1; k <= 5; k++) d += `L${x + (w * k) / 10},${y - h + (h * k) / 5.2}L${x + (w * k) / 17},${y - h + (h * k) / 5.2}`;
  d += `L${x},${y}`;
  for (let k = 5; k >= 1; k--) d += `L${x - (w * k) / 17},${y - h + (h * k) / 5.2}L${x - (w * k) / 10},${y - h + (h * k) / 5.2}`;
  return d + "Z";
}).join("");
const CLOUDS = Array.from({ length: 11 }, (_, i) => ({
  x: random("cx" + i) * 2000, y: 90 + random("cy" + i) * 330, w: 240 + random("cw" + i) * 330, v: 9 + random("cv" + i) * 16, o: 0.35 + random("co" + i) * 0.45,
}));
const GLINTS = Array.from({ length: 70 }, (_, i) => ({
  y: 742 + 150 * Math.pow(random("gy" + i), 1.4), dx: (random("gx" + i) - 0.5) * 2, w: 30 + random("gw" + i) * 120, ph: random("gp" + i) * 6.3,
}));
const SUN: Pt = [1010, 470];

/** The playing video. `t` in seconds keeps two screens in sync; defaults to the scene clock. */
export const AlpineArt: React.FC<{ t?: number; style?: React.CSSProperties }> = ({ t: tIn, style }) => {
  const frame = useCurrentFrame();
  const t = tIn ?? frame / 30;
  const zoom = 1.03 + 0.03 * Math.sin(t * 0.12);
  return (
    <svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" style={{ width: "100%", height: "100%", display: "block", ...style }}>
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          {[["0", "#20225c"], [".22", "#573083"], [".42", "#b04a86"], [".56", "#f0735f"], [".68", "#ffb25a"], [".8", "#ffe2a4"]].map(([o, c]) => <stop key={o} offset={o} stopColor={c} />)}
        </linearGradient>
        <radialGradient id="glow"><stop offset="0" stopColor="#fff3c9" stopOpacity=".95" /><stop offset=".25" stopColor="#ffd079" stopOpacity=".6" /><stop offset="1" stopColor="#ff8a5c" stopOpacity="0" /></radialGradient>
        <radialGradient id="cloud"><stop offset="0" stopColor="#ffd9c2" stopOpacity=".9" /><stop offset=".55" stopColor="#ff9f94" stopOpacity=".38" /><stop offset="1" stopColor="#c65b93" stopOpacity="0" /></radialGradient>
        <linearGradient id="ray" x1="0" y1="0" x2="0" y2="-1000" gradientUnits="userSpaceOnUse"><stop offset="0" stopColor="#fff0c0" stopOpacity=".5" /><stop offset=".45" stopColor="#ffd9a0" stopOpacity=".22" /><stop offset=".8" stopColor="#ffb0a0" stopOpacity="0" /></linearGradient>
        <linearGradient id="lake" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#f39a72" /><stop offset=".35" stopColor="#a34f80" /><stop offset="1" stopColor="#2a2154" /></linearGradient>
        <linearGradient id="mist" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ffc9a0" stopOpacity="0" /><stop offset=".6" stopColor="#ffc3a0" stopOpacity=".5" /><stop offset="1" stopColor="#ffb79c" stopOpacity="0" /></linearGradient>
        {LAYERS.map((l, i) => <linearGradient key={i} id={`r${i}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={l.top} /><stop offset="1" stopColor={l.bot} /></linearGradient>)}
      </defs>
      <g transform={`translate(800 450) scale(${zoom}) translate(-800 -450)`}>
        <rect x="-60" y="-60" width="1720" height="1020" fill="url(#sky)" />
        {Array.from({ length: 34 }, (_, i) => (
          <circle key={i} cx={random("sx" + i) * 1600} cy={random("sy" + i) * 210} r={0.9 + random("sr" + i) * 1.4} fill="#fff" opacity={0.25 + 0.4 * Math.abs(Math.sin(t * 1.3 + i))} />
        ))}
        <g transform={`translate(${SUN[0]} ${SUN[1]})`}>
          <g opacity=".42" transform={`rotate(${t * 1.6})`}>
            {Array.from({ length: 14 }, (_, i) => { const w = 26 + 46 * random("ray" + i); return [1, 0.55].map((q) => <path key={`${i}${q}`} d={`M0,0L${-w * q},-1000L${w * q},-1000Z`} fill="url(#ray)" transform={`rotate(${i * 25.7 + 9 * random("ra" + i)})`} />); })}
          </g>
          <circle r={430 + 14 * Math.sin(t * 0.9)} fill="url(#glow)" />
          <circle r="58" fill="#fffbe6" />
        </g>
        {CLOUDS.map((c, i) => {
          const x = ((c.x + t * c.v) % 2200) - 300;
          return <g key={i} opacity={c.o} transform={`translate(${x} ${c.y})`}>
            <ellipse rx={c.w} ry={c.w * 0.085} fill="url(#cloud)" /><ellipse cx={c.w * 0.25} cy={-14} rx={c.w * 0.5} ry={c.w * 0.1} fill="url(#cloud)" />
          </g>;
        })}
        {LAYERS.map((l, i) => (
          <g key={i} transform={`translate(${-60 - t * l.v} 0)`}>
            <path d={l.d} fill={`url(#r${i})`} /><path d={l.f} fill={l.lit} opacity={l.litO} />
            {i < 3 && <rect x="-40" y={590 + i * 34} width="2400" height="130" fill="url(#mist)" />}
          </g>
        ))}
        <rect x="-60" y="728" width="1720" height="240" fill="url(#lake)" />
        {GLINTS.map((g, i) => {
          const depth = (g.y - 742) / 150, spread = 90 + depth * 330;
          return <rect key={i} x={SUN[0] + g.dx * spread - g.w / 2 + 10 * Math.sin(t * 1.1 + g.ph)} y={g.y} width={g.w * (0.5 + depth)} height={2 + depth * 3} rx="2"
            fill="#ffe3ac" opacity={Math.max(0, 0.42 + 0.5 * Math.sin(t * 2.6 + g.ph)) * (1 - 0.35 * Math.abs(g.dx))} />;
        })}
        {[0, 1, 2, 3, 4].map((i) => {
          const x = ((200 + t * 34 + i * 46) % 1800) - 60, y = 300 + Math.abs(i - 2) * 20 - t * 1.4, k = 9 * Math.sin(t * 7 + i);
          return <path key={i} d={`M${x - 15},${y - k}Q${x - 6},${y - 6} ${x},${y}Q${x + 6},${y - 6} ${x + 15},${y - k}`} fill="none" stroke="#2a1d47" strokeWidth="3" strokeLinecap="round" />;
        })}
        <path d={PINES} fill="#150f2b" transform={`translate(${-20 - t * 13} 0)`} />
      </g>
    </svg>
  );
};

// ── Icons ────────────────────────────────────────────────────────
/** Same glyph as the popup's #i-airplay; stands in for SF Symbol "airplayvideo". */
export const AirPlayGlyph: React.FC<{ size: number; color?: string; w?: number }> = ({ size, color = "currentColor", w = 1.6 }) => (
  <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke={color} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" style={{ display: "block", flex: "none" }}>
    <path d="M5.5 14h-1A1.5 1.5 0 0 1 3 12.5v-7A1.5 1.5 0 0 1 4.5 4h11A1.5 1.5 0 0 1 17 5.5v7a1.5 1.5 0 0 1-1.5 1.5h-1" /><path d="M10 12l3.6 4.5H6.4z" fill={color} />
  </svg>
);
export const Icon: React.FC<{ d: string; size: number; color?: string; w?: number; fill?: boolean }> = ({ d, size, color = "currentColor", w = 1.8, fill }) => (
  <svg width={size} height={size} viewBox="0 0 20 20" fill={fill ? color : "none"} stroke={fill ? "none" : color} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" style={{ display: "block", flex: "none" }}><path d={d} /></svg>
);
export const I = {
  tv: "M3.5 4h13a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1h-13a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM7 16.7h6",
  homepods: "M3 9.5C3 7 4 5.5 6 5.5S9 7 9 9.5v2C9 14 8 15.5 6 15.5S3 14 3 11.5zM11 9.5c0-2.500 1-4 3-4s3 1.500 3 4v2c0 2.500-1 4-3 4s-3-1.500-3-4z",
  check: "M4.500 10.500l3.750 3.750L15.500 6.500", cross: "M5.500 5.500l9 9M14.500 5.500l-9 9",
  play: "M6 3.800v12.400a.8.8 0 0 0 1.200.7l10-6.200a.8.8 0 0 0 0-1.400l-10-6.200A.8.8 0 0 0 6 3.800z",
  pause: "M5.500 3.500h3v13h-3zM11.500 3.500h3v13h-3z",
  back: "M12 5l-5 5 5 5", fwd: "M8 5l5 5-5 5", reload: "M16 10a6 6 0 1 1-1.750-4.250L16 7.500M16 3.750V7.500h-3.750",
  lock: "M6 9V6.800a4 4 0 0 1 8 0V9M5 9h10v7.500H5z",
};
export const BeamIcon: React.FC<{ size: number; style?: React.CSSProperties }> = ({ size, style }) => (
  <Img src={staticFile(BRAND.icon)} style={{ width: size, height: size, borderRadius: size * 0.225, display: "block", flex: "none", ...style }} />
);

export const Chip: React.FC<{ children: React.ReactNode; bg?: string; fg?: string; size?: number; mono?: boolean; style?: React.CSSProperties }> =
  ({ children, bg = "#fff", fg = C.ink, size = 26, mono, style }) => (
  <span style={{ display: "inline-flex", alignItems: "center", gap: size * 0.4, fontSize: size, fontWeight: mono ? 600 : 650, padding: `${size * 0.36}px ${size * 0.72}px`, borderRadius: 999,
    background: bg, color: fg, letterSpacing: mono ? "-0.03em" : "-0.02em", fontFamily: mono ? MONO : FONT, whiteSpace: "nowrap",
    boxShadow: "0 14px 30px -16px rgba(20,40,80,.4), 0 0 0 1px rgba(0,0,0,.06)", ...style }}>{children}</span>
);

/** Pointer that eases between stops and ripples on clicks. Coordinates are the parent's. */
export const Cursor: React.FC<{ path: { at: number; x: number; y: number }[]; clicks?: number[]; size?: number; hideAt?: number }> =
  ({ path, clicks = [], size = 44, hideAt = 1e6 }) => {
  const f = useCurrentFrame();
  let { x, y } = path[0];
  for (let i = 1; i < path.length; i++) {
    const t = interpolate(f, [path[i].at - 26, path[i].at], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.inOut(Easing.cubic) });
    x = mix(x, path[i].x, t); y = mix(y, path[i].y, t);
  }
  const press = clicks.reduce((m, c) => Math.max(m, f >= c - 3 && f < c + 5 ? 1 : 0), 0);
  return (
    <div style={{ position: "absolute", left: x, top: y, zIndex: 50, opacity: Math.min(tw(f, path[0].at, path[0].at + 8, 0, 1), tw(f, hideAt, hideAt + 8, 1, 0)) }}>
      {clicks.map((c) => f >= c && f < c + 20 && (
        <div key={c} style={{ position: "absolute", width: size * 2, height: size * 2, left: -size, top: -size, borderRadius: "50%",
          border: `${size * 0.09}px solid ${BLUE}`, opacity: tw(f, c, c + 20, 0.9, 0), transform: `scale(${tw(f, c, c + 20, 0.2, 1)})` }} />
      ))}
      <svg width={size} height={size} viewBox="0 0 24 24" style={{ display: "block", marginLeft: -size * 0.2, marginTop: -size * 0.1, transform: `scale(${press ? 0.86 : 1})`, transformOrigin: "20% 10%", filter: "drop-shadow(0 3px 4px rgba(0,0,0,.35))" }}>
        <path d="M5 2.500v16.200l4.300-4 2.700 6.300 3-1.300-2.700-6.100h6z" fill="#111" stroke="#fff" strokeWidth="1.500" strokeLinejoin="round" />
      </svg>
    </div>
  );
};

// ── Windows ──────────────────────────────────────────────────────
export const Lights: React.FC<{ size?: number }> = ({ size = 12 }) => (
  <div style={{ display: "flex", gap: size * 0.67 }}>
    {["#ff5f57", "#febc2e", "#28c840"].map((c) => <span key={c} style={{ width: size, height: size, borderRadius: "50%", background: c, boxShadow: "inset 0 0 0 .5px rgba(0,0,0,.2)" }} />)}
  </div>
);

/** Video with a web player's controls. `pos` = playback position in seconds. */
export const WebPlayer: React.FC<{ pos: number; paused?: number; title?: boolean }> = ({ pos, paused = 0, title = true }) => (
  <div style={{ position: "absolute", inset: 0, overflow: "hidden", background: "#000" }}>
    <AlpineArt t={pos - 855} />
    <div style={{ position: "absolute", inset: 0, background: `rgba(10,8,24,${0.42 * paused})` }} />
    <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 170, background: "linear-gradient(transparent, rgba(8,6,20,.78))" }} />
    {title && <div style={{ position: "absolute", left: 30, bottom: 76, color: "#fff", fontSize: 26, fontWeight: 650, letterSpacing: "-.02em" }}>{TITLE}</div>}
    <div style={{ position: "absolute", left: 30, right: 30, bottom: 26, display: "flex", alignItems: "center", gap: 18, color: "#fff" }}>
      <Icon d={paused > 0.5 ? I.play : I.pause} fill size={26} />
      <span style={{ fontSize: 21, fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>{clock(pos)}</span>
      <div style={{ flex: 1, height: 6, borderRadius: 3, background: "rgba(255,255,255,.35)", position: "relative" }}>
        <div style={{ position: "absolute", inset: 0, width: `${(pos / 2890) * 100}%`, borderRadius: 3, background: "#fff" }} />
        <div style={{ position: "absolute", left: `${(pos / 2890) * 100}%`, top: -6, width: 18, height: 18, marginLeft: -9, borderRadius: "50%", background: "#fff" }} />
      </div>
      <span style={{ fontSize: 21, opacity: 0.8, fontVariantNumeric: "tabular-nums" }}>48:10</span>
    </div>
    {paused > 0 && (
      <div style={{ position: "absolute", left: "50%", top: "46%", width: 128, height: 128, marginLeft: -64, marginTop: -64, borderRadius: "50%", background: "rgba(20,18,40,.62)", display: "grid", placeItems: "center",
        opacity: paused, transform: `scale(${0.7 + 0.3 * paused})` }}><Icon d={I.pause} fill size={62} color="#fff" /></div>
    )}
  </div>
);

/** Brave with one video tab; 1160×800 by default. The Beam toolbar icon is centred at (w-74, 76). */
export const BrowserWindow: React.FC<{ w?: number; h?: number; pos: number; paused?: number; badge?: boolean; pressed?: boolean; style?: React.CSSProperties }> =
  ({ w = 1160, h = 800, pos, paused, badge = true, pressed, style }) => (
  <div style={{ width: w, height: h, borderRadius: 18, overflow: "hidden", background: "#fff", boxShadow: SHADOW, position: "relative", fontFamily: FONT, ...style }}>
    <div style={{ height: 48, background: "#dfe1e8", display: "flex", alignItems: "center", padding: "0 18px", gap: 22 }}>
      <Lights size={14} />
      <div style={{ alignSelf: "flex-end", height: 38, width: 270, borderRadius: "12px 12px 0 0", background: "#fbfbfd", display: "flex", alignItems: "center", gap: 10, padding: "0 16px", fontSize: 17, fontWeight: 500, color: C.ink }}>
        <span style={{ width: 16, height: 16, borderRadius: 5, background: "linear-gradient(#573083,#ffb25a)" }} />{TITLE}
      </div>
    </div>
    <div style={{ height: 56, background: "#fbfbfd", display: "flex", alignItems: "center", gap: 18, padding: "0 20px", borderBottom: "1px solid rgba(0,0,0,.08)", color: "#5f6368" }}>
      <Icon d={I.back} size={22} /><Icon d={I.fwd} size={22} color="#b7bac0" /><Icon d={I.reload} size={20} />
      <div style={{ flex: 1, height: 36, borderRadius: 18, background: "#eceef3", display: "flex", alignItems: "center", gap: 10, padding: "0 16px", fontSize: 18, color: C.ink }}><Icon d={I.lock} size={15} color="#5f6368" />alpine-film.example/live</div>
      <div style={{ width: 44, height: 44, borderRadius: 10, display: "grid", placeItems: "center", background: pressed ? "#dfe3ea" : "transparent", position: "relative", marginRight: 12 }}>
        <BeamIcon size={28} style={{ borderRadius: 5 }} />
        {badge && <span style={{ position: "absolute", right: -2, bottom: 0, fontSize: 14, fontWeight: 700, lineHeight: "18px", padding: "0 5px", borderRadius: 5, background: BLUE, color: "#fff" }}>3</span>}
      </div>
    </div>
    <div style={{ position: "absolute", left: 0, right: 0, top: 105, bottom: 0 }}><WebPlayer pos={pos} paused={paused} /></div>
  </div>
);

export type BeamState = "ready" | "loaded" | "airplaying";
/** AppController.buildWindow(): 420×280 pt content (44 pt top bar) under a 28 pt title bar. AirPlay button centre ≈ (391, 50). */
export const BeamWindow: React.FC<{ state: BeamState; pos: number; s?: number; open?: boolean; style?: React.CSSProperties }> = ({ state, pos, s = 2, open, style }) => {
  const label = { ready: "Ready", loaded: "Loaded — click AirPlay icon →", airplaying: "AirPlaying on Apple TV" }[state];
  const on = state === "airplaying";
  return (
    <Scaled w={420} h={308} s={s} style={{ borderRadius: 11 * s, overflow: "hidden", boxShadow: SHADOW, background: "#f6f6f6", fontFamily: FONT, ...style }}>
      <div style={{ height: 28, position: "relative", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, fontWeight: 600, color: "#3a3a3c" }}>
        <div style={{ position: "absolute", left: 10, top: 8 }}><Lights /></div>Beam
      </div>
      <div style={{ height: 44, position: "relative", borderBottom: "1px solid #d9d9dc", boxSizing: "border-box" }}>
        <div style={{ position: "absolute", left: 10, top: 9, width: 62, height: 26, borderRadius: 7, background: "#fff", boxShadow: "0 0 0 .5px rgba(0,0,0,.18), 0 1px 1.5px rgba(0,0,0,.14)", display: "grid", placeItems: "center",
          fontSize: 13, color: state === "ready" ? "#b0b0b4" : C.ink }}>{state === "ready" ? "Play" : "Pause"}</div>
        <div style={{ position: "absolute", left: 80, top: 12, width: 286, height: 20, lineHeight: "20px", fontSize: 13, fontWeight: 500, color: on ? "#007aff" : C.ink, whiteSpace: "nowrap" }}>{label}</div>
        <div style={{ position: "absolute", right: 12, top: 9, width: 34, height: 26, borderRadius: 7, background: open ? "#dcdce0" : "#fff", boxShadow: "0 0 0 .5px rgba(0,0,0,.18), 0 1px 1.5px rgba(0,0,0,.14)", display: "grid", placeItems: "center" }}>
          <AirPlayGlyph size={18} color={on ? "#007aff" : "#3a3a3c"} />
        </div>
      </div>
      <div style={{ height: 236, background: "#000", position: "relative", overflow: "hidden" }}>
        {state === "loaded" && <AlpineArt t={pos - 855} />}
      </div>
    </Scaled>
  );
};

const ROUTES = [{ n: TV_NAME, i: I.tv }, { n: "Home Theater", i: I.homepods }, { n: "Bedroom TV", i: I.tv }];
/** AVRoutePickerView's popover, 250×~126 pt. Row centres at y = 27, 65, 103. */
export const RoutePicker: React.FC<{ s?: number; hover?: number; picked?: number; style?: React.CSSProperties }> = ({ s = 2, hover = -1, picked = -1, style }) => (
  <Scaled w={250} h={130} s={s} style={{ borderRadius: 13 * s, background: "rgba(250,250,252,.97)", boxShadow: "0 30px 60px -18px rgba(10,20,50,.5), 0 0 0 1px rgba(0,0,0,.12)", fontFamily: FONT, ...style }}>
    <div style={{ padding: 8 }}>
      {ROUTES.map((r, i) => (
        <div key={r.n} style={{ height: 38, borderRadius: 8, display: "flex", alignItems: "center", gap: 10, padding: "0 10px", fontSize: 14, fontWeight: 500,
          background: hover === i ? "#007aff" : "transparent", color: hover === i ? "#fff" : C.ink }}>
          <Icon d={r.i} size={21} w={1.4} /><span style={{ flex: 1 }}>{r.n}</span>{picked === i && <Icon d={I.check} size={17} w={2.2} />}
        </div>
      ))}
    </div>
  </Scaled>
);

/** AppController.buildStatusItem(): the status-item menu while casting, 244 pt wide. Rows: status, Show, Stop, Updates, Quit. */
export const BeamMenu: React.FC<{ s?: number; hover?: string; style?: React.CSSProperties }> = ({ s = 2, hover, style }) => {
  const Row: React.FC<{ t: string; k?: string; off?: boolean }> = ({ t, k, off }) => (
    <div style={{ height: 24, borderRadius: 6, display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 10px", fontSize: 13.5, fontWeight: 450,
      background: hover === t ? "#007aff" : "transparent", color: hover === t ? "#fff" : off ? "#9a9aa0" : C.ink }}><span>{t}</span><span style={{ color: hover === t ? "#fff" : "#8a8a90" }}>{k}</span></div>
  );
  const Sep = () => <div style={{ height: 1, background: "rgba(0,0,0,.12)", margin: "5px 10px" }} />;
  return (
    <Scaled w={244} h={152} s={s} style={{ borderRadius: 11 * s, background: "rgba(248,248,251,.97)", boxShadow: "0 30px 60px -18px rgba(10,20,50,.5), 0 0 0 1px rgba(0,0,0,.12)", fontFamily: FONT, ...style }}>
      <div style={{ padding: 5 }}>
        <Row t="AirPlaying on Apple TV" off /><Sep /><Row t="Show Player Window" k="⌘O" /><Row t="Stop AirPlay" k="⌘S" /><Sep /><Row t="Check for Updates…" /><Row t="Quit Beam" k="⌘Q" />
      </div>
    </Scaled>
  );
};

// ── Mac desktop and its other work (all invented) ────────────────
export const NotesWindow: React.FC<{ w: number; h: number; typed?: number; style?: React.CSSProperties }> = ({ w, h, typed = 1e6, style }) => {
  const body = ["Book the hut for Friday", "Ask Noor about the ridge trail", "Pack the small tripod", "Two thermoses, not one"];
  let left = typed;
  return (
    <div style={{ width: w, height: h, borderRadius: 16, overflow: "hidden", background: "#fff", boxShadow: SHADOW, display: "flex", fontFamily: FONT, ...style }}>
      <div style={{ width: w * 0.3, background: "#f1f1f4", padding: 20, borderRight: "1px solid rgba(0,0,0,.08)", boxSizing: "border-box" }}>
        <Lights size={14} />
        {["Weekend plan", "Reading list", "Studio paint colors", "Bread, attempt 4"].map((n, i) => (
          <div key={n} style={{ marginTop: i ? 6 : 26, padding: "13px 14px", borderRadius: 10, background: i ? "transparent" : "#ffd968", fontSize: 21, fontWeight: 600, color: C.ink, whiteSpace: "nowrap", overflow: "hidden" }}>{n}</div>
        ))}
      </div>
      <div style={{ flex: 1, padding: "46px 48px", color: C.ink }}>
        <div style={{ fontSize: 44, fontWeight: 750, letterSpacing: "-.03em", marginBottom: 22 }}>Weekend plan</div>
        {body.map((l) => {
          const n = Math.max(0, Math.min(l.length, left)); const cur = left >= 0 && left <= l.length; left -= l.length;
          return n > 0 || cur ? <div key={l} style={{ fontSize: 28, lineHeight: 1.75, display: "flex", alignItems: "center", gap: 14 }}>
            <span style={{ width: 20, height: 20, borderRadius: "50%", border: "2.500px solid #e0a800", boxSizing: "border-box" }} />{l.slice(0, n)}{cur && <span style={{ width: 3, height: 32, background: "#e0a800", marginLeft: -10 }} />}</div> : null;
        })}
      </div>
    </div>
  );
};

const CODE: [string, string][] = [["func ", "#ff7ab2"], ["tileColor", "#67b7a4"], ["(for hour: Int) -> Color {", "#e6e6ea"], ["\n    switch ", "#ff7ab2"], ["hour {", "#e6e6ea"], ["\n    case ", "#ff7ab2"], ["5..<9:   ", "#d9c97c"], ["return .dawn", "#e6e6ea"],
  ["\n    case ", "#ff7ab2"], ["9..<17:  ", "#d9c97c"], ["return .noon", "#e6e6ea"], ["\n    case ", "#ff7ab2"], ["17..<21: ", "#d9c97c"], ["return .alpenglow", "#e6e6ea"], ["\n    default: ", "#ff7ab2"], ["return .night", "#e6e6ea"], ["\n    }\n}", "#e6e6ea"]];
export const CodeWindow: React.FC<{ w: number; h: number; typed?: number; style?: React.CSSProperties }> = ({ w, h, typed = 1e6, style }) => {
  let left = typed;
  return (
    <div style={{ width: w, height: h, borderRadius: 16, overflow: "hidden", background: "#1f2024", boxShadow: SHADOW, ...style }}>
      <div style={{ height: 50, background: "#2b2c31", display: "flex", alignItems: "center", padding: "0 20px", gap: 26, color: "#c9c9cf", fontSize: 19, fontWeight: 600, fontFamily: FONT }}><Lights size={14} />TilePalette.swift</div>
      <pre style={{ margin: 0, padding: "30px 36px", fontFamily: MONO, fontSize: 25, lineHeight: 1.62 }}>
        {CODE.map(([t, c], i) => { const n = Math.max(0, Math.min(t.length, left)); left -= t.length; return <span key={i} style={{ color: c }}>{t.slice(0, n)}</span>; })}
        <span style={{ borderLeft: "3px solid #0a84ff" }} />
      </pre>
    </div>
  );
};

/** 1440×900 desktop with a menu bar; children are positioned in those points. Beam's status icon sits at (1238, 17). */
export const Desktop: React.FC<{ app: string; children?: React.ReactNode; beamOn?: boolean }> = ({ app, children, beamOn }) => (
  <div style={{ width: 1440, height: 900, position: "relative", overflow: "hidden", background: "linear-gradient(150deg,#7fb4ea 0%,#a9c9f2 40%,#e9d7ea 75%,#f6cdb8 100%)", fontFamily: FONT }}>
    {children}
    <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: 34, background: "rgba(255,255,255,.62)", display: "flex", alignItems: "center", gap: 24, padding: "0 22px", fontSize: 18, color: C.ink, fontWeight: 500 }}>
      <b>{app}</b><span>File</span><span>Edit</span><span>View</span><span style={{ flex: 1 }} />
    </div>
    <div style={{ position: "absolute", left: 1220, top: 0, width: 36, height: 34, display: "grid", placeItems: "center", background: beamOn ? "rgba(0,0,0,.14)" : "transparent", borderRadius: 6 }}><AirPlayGlyph size={24} color={C.ink} /></div>
    <span style={{ position: "absolute", right: 22, top: 6, fontSize: 18, fontWeight: 500, color: C.ink }}>Sat 8:14 PM</span>
  </div>
);
export const Banner: React.FC<{ k: number }> = ({ k }) => (
  <div style={{ position: "absolute", right: 24 - (1 - k) * 480, top: 54, width: 440, borderRadius: 22, background: "rgba(250,250,252,.96)", padding: "18px 20px", display: "flex", gap: 16, alignItems: "center", boxShadow: "0 24px 50px -16px rgba(0,0,0,.45)", fontFamily: FONT }}>
    <span style={{ width: 56, height: 56, borderRadius: 14, background: "linear-gradient(#5be675,#1fbf45)", flex: "none", display: "grid", placeItems: "center" }}><span style={{ width: 32, height: 26, borderRadius: "50%", background: "#fff" }} /></span>
    <div><div style={{ fontSize: 23, fontWeight: 700 }}>Noor</div><div style={{ fontSize: 21, color: "#3a3a3c" }}>are you still at your desk??</div></div>
  </div>
);

/** MacBook: `w` = lid width; children fill a 1440×900 desktop. Total height ≈ w × 0.665. */
export const Laptop: React.FC<{ w: number; children: React.ReactNode; style?: React.CSSProperties }> = ({ w, children, style }) => {
  const b = w * 0.016, sw = w - 2 * b, s = sw / 1440;
  return (
    <div style={{ position: "absolute", width: w, filter: "drop-shadow(0 34px 34px rgba(20,30,60,.32))", ...style }}>
      <div style={{ background: "#0d0d10", padding: b, borderRadius: `${w * 0.026}px ${w * 0.026}px 0 0`, boxShadow: "inset 0 0 0 1.500px #4a4a50" }}>
        <Scaled w={1440} h={900} s={s} style={{ overflow: "hidden", borderRadius: w * 0.012 }}>{children}</Scaled>
      </div>
      <div style={{ marginLeft: -w * 0.07, width: w * 1.14, height: w * 0.026, borderRadius: `${w * 0.004}px ${w * 0.004}px ${w * 0.024}px ${w * 0.024}px`, background: "linear-gradient(#e4e5ea,#9fa1a9)" }}>
        <div style={{ width: "16%", height: "38%", margin: "0 auto", background: "#8d8f97", borderRadius: "0 0 8px 8px" }} />
      </div>
    </div>
  );
};

/** 16:9 TV: `w` = screen width. `on` 0–1 fades the picture in. */
export const TV: React.FC<{ w: number; on?: number; children?: React.ReactNode; style?: React.CSSProperties; stand?: boolean; glow?: boolean }> = ({ w, on = 1, children, style, stand = true, glow = true }) => {
  const h = (w * 9) / 16, b = Math.max(6, w * 0.011);
  return (
    <div style={{ position: "absolute", width: w + 2 * b, ...style }}>
      {glow && <div style={{ position: "absolute", inset: `-${w * 0.09}px`, bottom: 0, background: "radial-gradient(closest-side, rgba(255,140,90,.42), rgba(150,80,170,.2) 60%, transparent)", opacity: on }} />}
      <div style={{ position: "relative", background: "#0b0b0e", padding: b, borderRadius: b * 1.7, boxShadow: "0 50px 90px -40px rgba(20,30,60,.7), inset 0 0 0 1.500px #45454c" }}>
        <div style={{ width: w, height: h, position: "relative", overflow: "hidden", borderRadius: b * 0.5, background: "#050507" }}>
          <div style={{ position: "absolute", inset: 0, opacity: on }}>{children}</div>
        </div>
      </div>
      {stand && <div style={{ width: w * 0.3, height: w * 0.032, margin: "0 auto", background: "linear-gradient(#3b3b42,#17171b)", clipPath: "polygon(14% 0,86% 0,100% 100%,0 100%)" }} />}
    </div>
  );
};
export const TvLabel: React.FC<{ size?: number; style?: React.CSSProperties; on?: boolean }> = ({ size = 26, style, on = true }) => (
  <Chip size={size} style={style}><Icon d={I.tv} size={size * 1.15} color={on ? BLUE : C.faint} w={1.7} />{TV_NAME}</Chip>
);

/** Quadratic beam from a to b; `k` 0–1 draws it, then light runs along it. */
export const BeamArc: React.FC<{ a: Pt; b: Pt; lift: number; k: number; w?: number }> = ({ a, b, lift, k, w = 8 }) => {
  const f = useCurrentFrame();
  const c: Pt = [(a[0] + b[0]) / 2, Math.min(a[1], b[1]) - lift];
  const at = (t: number): Pt => [0, 1].map((i) => (1 - t) ** 2 * a[i] + 2 * t * (1 - t) * c[i] + t * t * b[i]) as Pt;
  const d = `M${a}Q${c} ${b}`;
  return (
    <svg width="1920" height="1080" style={{ position: "absolute", left: 0, top: 0, overflow: "visible" }}>
      {[{ s: w * 5, o: 0.12 }, { s: w * 2.4, o: 0.25 }, { s: w, o: 1 }].map((l) => (
        <path key={l.s} d={d} pathLength={1} fill="none" stroke={BLUE} strokeWidth={l.s} strokeLinecap="round" strokeDasharray="1 1.100" strokeDashoffset={1 - k} opacity={k > 0.01 ? l.o : 0} />
      ))}
      {k > 0.05 && [0, 1, 2, 3, 4].map((i) => {
        const t = (f / 46 + i / 5) % 1;
        const [x, y] = at(t);
        return t < k ? <circle key={i} cx={x} cy={y} r={w * 0.95} fill="#fff" opacity={Math.sin(t * Math.PI)} /> : null;
      })}
    </svg>
  );
};
