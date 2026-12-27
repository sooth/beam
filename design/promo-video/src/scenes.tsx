import React from "react";
import { AbsoluteFill, Easing, interpolate, Sequence, useCurrentFrame } from "remotion";
import { Backdrop, Brand, C, Captions, Copy, EndCard, FONT, Move, Rect, Ring, Scene, Shot, tw } from "./lib";
import {
  AirPlayGlyph, AlpineArt, Banner, BeamArc, BeamIcon, BeamMenu, BeamState, BeamWindow, BLUE, BrowserWindow, Chip, CodeWindow, Cursor, Desktop,
  GREEN, I, Icon, Laptop, mix, MONO, NotesWindow, RED, rise, RoutePicker, SHADOW, sp, TV, TvLabel,
} from "./components";

export type SceneFC = React.FC<{ dur: number }>;
const OVERLAP = 10;

/** Scenes back to back, cross-dissolving OVERLAP frames. Returns [element, total frames]. */
export const timeline = (scenes: [SceneFC, number][]): [React.ReactNode, number] => {
  let at = 0;
  const els = scenes.map(([S, dur], i) => {
    const el = <Sequence key={i} from={at} durationInFrames={dur}><S dur={dur} /></Sequence>;
    at += dur - OVERLAP;
    return el;
  });
  return [<AbsoluteFill style={{ fontFamily: FONT }}><Backdrop />{els}</AbsoluteFill>, at + OVERLAP];
};

export const End: SceneFC = ({ dur }) => <EndCard dur={dur} kicker="macOS 13+ · Signed & Notarized · Free & MIT" title="Beam" />;

const LeftCopy: React.FC<{ items: Copy[]; w?: number; top?: number }> = ({ items, w = 560, top = 320 }) => (
  <><Brand /><div style={{ position: "absolute", left: 100, top, height: 560 }}><Captions width={w} items={items} /></div></>
);
const At: React.FC<{ x: number; y: number; children: React.ReactNode; style?: React.CSSProperties }> = ({ x, y, children, style }) => (
  <div style={{ position: "absolute", left: x, top: y, ...style }}>{children}</div>
);
/** Words of a headline springing up one after another. */
const Kinetic: React.FC<{ lines: { t: string; color?: string }[]; size: number; d?: number; step?: number }> = ({ lines, size, d = 0, step = 4 }) => {
  const f = useCurrentFrame();
  let n = 0;
  return (
    <div style={{ textAlign: "center", fontSize: size, fontWeight: 750, letterSpacing: "-0.045em", lineHeight: 1.06 }}>
      {lines.map((l) => (
        <div key={l.t} style={{ color: l.color ?? C.ink }}>
          {l.t.split(" ").map((w, i) => <span key={i} style={{ display: "inline-block", marginRight: "0.24em", ...rise(sp(f, d + step * n++), 46) }}>{w}</span>)}
        </div>
      ))}
    </div>
  );
};

// ═════════════════════════════ Tour ══════════════════════════════

/** Brave's video lifts out of the tab, rides the beam, and lands on the TV. */
export const TourIntro: SceneFC = ({ dur }) => {
  const f = useCurrentFrame();
  const k = sp(f, 8), tv = sp(f, 14), arc = tw(f, 40, 74, 0, 1), on = tw(f, 85, 92, 0, 1), fly = interpolate(f, [46, 90], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.inOut(Easing.quad) }), icon = sp(f, 34);
  const pos = 858 + f / 30;
  return (
    <Scene dur={dur}>
      <At x={0} y={70} style={{ right: 0 }}><Kinetic size={104} lines={[{ t: "AirPlay from Brave." }, { t: "Without screen mirroring.", color: C.accent }]} /></At>
      <At x={110} y={480} style={rise(k, 80)}><div style={{ width: 700, height: 483 }}><div style={{ transform: "scale(.6035)", transformOrigin: "0 0" }}><BrowserWindow pos={pos} /></div></div></At>
      <TV w={780} on={on} style={{ left: 1010, top: 468, ...rise(tv, 80) }}><AlpineArt t={pos - 855} /></TV>
      <BeamArc a={[470, 640]} b={[1400, 640]} lift={530} k={arc} />
      {fly > 0 && fly < 1 && (() => {
        const x = mix(470, 1409, fly), y = mix(640, 696, fly) - 2 * fly * (1 - fly) * 530, w = mix(230, 780, fly ** 3);
        return <div style={{ position: "absolute", left: x - w / 2, top: y - w * 0.28, width: w, height: w * 0.5625, borderRadius: mix(18, 4, fly), overflow: "hidden", outline: `${4 * (1 - fly)}px solid #fff`,
          boxShadow: `0 0 70px ${BLUE}, 0 20px 40px rgba(0,0,0,.3)`, opacity: Math.min(1, fly * 12) }}><AlpineArt t={pos - 855} /></div>;
      })()}
      <At x={883} y={316} style={{ ...rise(icon, 30), filter: `drop-shadow(0 0 ${24 * arc}px ${BLUE})` }}><BeamIcon size={104} /></At>
      <At x={1190} y={968} style={{ width: 440, display: "flex", justifyContent: "center", ...rise(sp(f, 84), 20) }}><TvLabel size={30} /></At>
    </Scene>
  );
};

/** Brave at 14:22 → click the Beam icon → the real popup → AirPlay on the recommended stream. */
export const Detect: SceneFC = ({ dur }) => {
  const f = useCurrentFrame();
  const OPEN = 66, CAST = 206;
  const pos = 862 + (f - OPEN) / 30;
  const box = { x: 700, y: 130, w: 1120, h: 820 };
  const W = 1120, H = 820, icon: [number, number] = [W - 54, 76];
  // Popup drawn 346 px wide, hanging off the toolbar icon.
  const pw = 346, ps = pw / 768, ph = 836 * ps, px = W - pw - 16, py = 104;
  const pt = (x: number, y: number): [number, number] => [px + x * ps, py + y * ps];
  const views: { at: number; r: Rect }[] = [
    { at: 84, r: [px - 150, py - 8, W, py + ph + 14] },
    { at: 142, r: [px - 24, py + 39, W, py + 39 + (386 * H) / W] },
  ];
  let r: Rect = [0, 0, W, H];
  for (const v of views) { const t = tw(f, v.at, v.at + 32, 0, 1); r = r.map((a, i) => mix(a, v.r[i], t)) as Rect; }
  const s = Math.min(W / (r[2] - r[0]), H / (r[3] - r[1]));
  const X = Math.min(0, Math.max(W - W * s, W / 2 - (s * (r[0] + r[2])) / 2)), Y = Math.min(0, Math.max(H - H * s, H / 2 - (s * (r[1] + r[3])) / 2));
  const o = sp(f, OPEN, 18, 210);
  const ring = (from: number, to: number, q: Rect) => {
    const [a, b] = pt(q[0], q[1]), [c, d] = pt(q[2], q[3]), op = Math.min(tw(f, from, from + 10, 0, 1), tw(f, to - 8, to, 1, 0));
    return <div style={{ position: "absolute", left: a - 3, top: b - 3, width: c - a + 6, height: d - b + 6, borderRadius: 7, border: `${5 / s}px solid ${C.ring}`, boxSizing: "border-box", opacity: op,
      transform: `scale(${tw(f, from, from + 14, 1.06, 1)})`, boxShadow: `0 0 ${26 / s}px ${C.ring}99` }} />;
  };
  const [bx, by] = pt(662, 232);
  return (
    <Scene dur={dur}>
      <LeftCopy w={540} items={[
        { at: 0, eyebrow: "In Brave", title: "Play your video.", sub: "Any non-DRM stream, in the tab you're already watching." },
        { at: 76, eyebrow: "Detected Streams", title: "Beam has already found it.", sub: "HLS, MP4 and DASH streams, best one first." },
        { at: 160, eyebrow: "One click", title: "Press AirPlay.", sub: "It starts from 14:22, right where the tab is." },
      ]} />
      <div style={{ position: "absolute", left: box.x, top: box.y, width: W, height: H, borderRadius: 18, overflow: "hidden", boxShadow: SHADOW }}>
        <div style={{ position: "absolute", width: W, height: H, transformOrigin: "0 0", transform: `translate(${X}px,${Y}px) scale(${s})` }}>
          <BrowserWindow w={W} h={H} pos={pos} pressed={f >= OPEN} style={{ borderRadius: 0, boxShadow: "none" }} />
          <div style={{ position: "absolute", left: px, top: py, width: pw, height: ph, borderRadius: 10, overflow: "hidden", opacity: Math.min(1, o * 1.6), transform: `scale(${0.7 + 0.3 * o})`, transformOrigin: "90% 0",
            boxShadow: "0 24px 50px -10px rgba(0,0,0,.5), 0 0 0 .5px rgba(0,0,0,.3)" }}>
            <Popup name="detected" w={pw} />
            {f >= CAST && <div style={{ position: "absolute", inset: 0 }}><Popup name="busy" w={pw} /></div>}
          </div>
          {ring(112, 156, [40, 176, 728, 272])}
          {ring(178, CAST + 4, [590, 198, 716, 250])}
          <Cursor size={interpolate(s, [1, 3], [40, 17], { extrapolateRight: "clamp" })} path={[{ at: 14, x: 620, y: 420 }, { at: OPEN - 4, x: icon[0], y: icon[1] }, { at: CAST - 6, x: bx, y: by }]} clicks={[OPEN, CAST]} />
        </div>
      </div>
    </Scene>
  );
};
const Popup: React.FC<{ name: string; w: number }> = ({ name, w }) => {
  const h = { detected: 836, busy: 836, casting: 1050, manual: 988 }[name]!;
  return <Shot src={`popup-${name}-hi.png`} iw={768} ih={h} box={{ x: 0, y: 0, w, h: (w * h) / 768 }} moves={[]} />;
};

/** The tab hands its URL and headers to Beam's proxy; AVPlayer reads from there; the tab pauses. */
export const Handoff: SceneFC = ({ dur }) => {
  const f = useCurrentFrame();
  const HEAD = ["Cookie", "Referer", "User-Agent"];
  const paused = tw(f, 92, 104, 0, 1);
  const pos = 862 + Math.min(f, 98) / 120;
  const lan = tw(f, 78, 92, 0, 1), out = tw(f, 96, 118, 0, 1), play = f > 112;
  const y = 610;
  return (
    <Scene dur={dur}>
      <Brand />
      <At x={360} y={130} style={{ height: 240 }}><Captions width={1200} align="center" items={[
        { at: 0, title: "Beam takes the stream, not the screen.", sub: "The URL goes over with the headers the site expects." },
        { at: 104, title: "The tab pauses. The Mac app plays.", sub: "Apple's own AVPlayer, fed by a proxy on your local network." },
      ]} /></At>
      <svg width="1920" height="1080" style={{ position: "absolute" }}>
        {[[620, 760, tw(f, 18, 34, 0, 1)], [1160, 1300, out]].map(([a, b, k], i) => <g key={i}>
          <line x1={a} x2={b} y1={y} y2={y} stroke="#c9d4e4" strokeWidth="8" strokeLinecap="round" />
          <line x1={a} x2={mix(a, b, k)} y1={y} y2={y} stroke={BLUE} strokeWidth="8" strokeLinecap="round" opacity={k > 0 ? 1 : 0} />
          {k >= 1 && [0, 1, 2].map((n) => { const t = (f / 30 + n / 3) % 1; return <circle key={n} cx={mix(a, b, t)} cy={y} r="9" fill="#fff" stroke={BLUE} strokeWidth="4" opacity={Math.sin(t * Math.PI)} />; })}
        </g>)}
      </svg>
      <At x={80} y={434} style={rise(sp(f, 4), 50)}><div style={{ width: 540, height: 372 }}><div style={{ transform: `scale(${540 / 1160})`, transformOrigin: "0 0" }}><BrowserWindow pos={pos} paused={paused} /></div></div></At>
      <At x={760} y={424} style={{ width: 400, height: 392, display: "flex", flexDirection: "column", borderRadius: 34, background: "#fff", boxShadow: SHADOW, ...rise(sp(f, 10), 50) }}>
        <div style={{ display: "flex", alignItems: "center", gap: 18, padding: "26px 28px 0" }}><BeamIcon size={62} /><div><div style={{ fontSize: 31, fontWeight: 700, letterSpacing: "-.03em" }}>Beam</div><div style={{ fontSize: 22, color: C.sub }}>LAN proxy</div></div></div>
        <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center", margin: "24px 24px 24px", padding: "0 24px", borderRadius: 22, background: `rgba(10,132,255,${0.05 + 0.07 * lan})`, opacity: 0.25 + 0.75 * lan }}>
          <div style={{ fontSize: 24, fontWeight: 650, color: C.accent, marginBottom: 12 }}>Served on your LAN</div>
          <div style={{ fontFamily: MONO, fontSize: 27, letterSpacing: "-.05em", lineHeight: 1.35, color: C.ink }}>/s/q7Xk…/entry/<br />master.m3u8</div>
        </div>
      </At>
      {["master.m3u8", ...HEAD].map((h, i) => {
        // Chips lift off the tab and settle in a row under Beam.
        const k = tw(f, 22 + i * 9, 52 + i * 9, 0, 1), x0 = 350, x1 = [862, 1058, 850, 1036][i], y1 = [850, 850, 914, 914][i];
        return <At key={h} x={mix(x0, x1, k)} y={mix(650, y1, k) - 90 * Math.sin(Math.PI * k)} style={{ opacity: Math.min(1, k * 5), transform: `translateX(-50%) scale(${0.8 + 0.2 * k})` }}>
          <Chip mono size={24} bg={i ? "#e8f3ff" : BLUE} fg={i ? "#004e9e" : "#fff"}>{h}</Chip></At>;
      })}
      <At x={1300} y={424} style={rise(sp(f, 16), 50)}><BeamWindow state={play ? "loaded" : "ready"} pos={862 + Math.max(0, f - 112) / 30} s={1.285} /></At>
      <At x={80} y={860} style={{ width: 540, textAlign: "center", ...rise(sp(f, 96), 16) }}><Chip size={26}><Icon d={I.pause} fill size={24} color={C.sub} />Tab paused</Chip></At>
      <At x={1300} y={860} style={{ width: 540, textAlign: "center", ...rise(sp(f, 118), 16) }}><Chip size={26}><Icon d={I.play} fill size={24} color={BLUE} />Starts at 14:22</Chip></At>
    </Scene>
  );
};

/** Beam's window: open Apple's route picker, choose the TV, status flips. */
export const Pick: SceneFC = ({ dur }) => {
  const f = useCurrentFrame();
  const S = 2.35, X = 760, Y = 190, OPEN = 52, PICK = 132;
  const state: BeamState = f >= PICK + 10 ? "airplaying" : "loaded";
  const o = sp(f, OPEN, 18, 210) * tw(f, PICK + 12, PICK + 22, 1, 0);
  const bx = X + 391 * S, by = Y + 50 * S, mx = bx - 330, my = by + 46;
  const on = tw(f, PICK + 14, PICK + 34, 0, 1);
  const row = (i: number) => my + (27 + 38 * i) * 2;
  const hover = f > PICK - 14 ? 0 : f > OPEN + 28 && f < OPEN + 56 ? 1 : -1;
  return (
    <Scene dur={dur}>
      <LeftCopy w={580} items={[
        { at: 0, eyebrow: "The Beam window", title: "Pick your TV.", sub: "Beam uses Apple's own AirPlay picker." },
        { at: OPEN + 24, eyebrow: "Native AirPlay 2", title: "Home Theater, too.", sub: "HomePod groups are in the list, like in any AirPlay 2 app." },
        { at: PICK + 12, eyebrow: "That's it", title: "It's on the TV.", sub: "The Apple TV plays the stream. Your Mac just passes it along." },
      ]} />
      <At x={X} y={Y} style={rise(sp(f, 2), 60)}><BeamWindow state={state} pos={862 + f / 30} s={S} open={f >= OPEN && f < PICK + 14} /></At>
      <div style={{ position: "absolute", left: mx, top: my, opacity: Math.min(1, o * 1.5), transform: `scale(${0.85 + 0.15 * o})`, transformOrigin: "68% 0" }}><RoutePicker s={2} hover={hover} picked={f >= PICK ? 0 : -1} /></div>
      <div style={{ position: "absolute", left: X + 74 * S, top: Y + 36 * S, width: 172 * S, height: 28 * S, borderRadius: 16, border: `5px solid ${C.ring}`, boxShadow: `0 0 28px ${C.ring}8c`, boxSizing: "border-box",
        opacity: Math.min(tw(f, PICK + 26, PICK + 36, 0, 1), tw(f, dur - 16, dur - 8, 1, 0)), transform: `scale(${tw(f, PICK + 26, PICK + 40, 1.06, 1)})` }} />
      <TV w={680} on={on} style={{ left: X + 376, top: Y + 300, zIndex: 2, opacity: tw(f, PICK + 14, PICK + 24, 0, 1), transform: `translateY(${tw(f, PICK + 14, PICK + 34, 60, 0)}px)` }}><AlpineArt t={7 + f / 30} /></TV>
      <At x={X + 376} y={Y + 740} style={{ width: 695, textAlign: "center", zIndex: 3, ...rise(sp(f, PICK + 26), 16) }}><TvLabel size={28} /></At>
      <Cursor size={52} hideAt={PICK + 14} path={[{ at: 16, x: 1250, y: 700 }, { at: OPEN - 4, x: bx, y: by }, { at: OPEN + 32, x: mx + 300, y: row(1) }, { at: PICK - 8, x: mx + 330, y: row(0) }]} clicks={[OPEN, PICK]} />
    </Scene>
  );
};

/** The TV keeps playing while the Mac swipes to other work, then leaves altogether. */
export const Free: SceneFC = ({ dur }) => {
  const f = useCurrentFrame();
  const swipe = tw(f, 34, 62, 0, 1), leave = tw(f, 132, 164, 0, 1);
  const w = mix(1010, 1400, leave);
  const t = 14 + f / 30;
  return (
    <Scene dur={dur}>
      <div style={{ opacity: 1 - leave }}><LeftCopy top={170} w={600} items={[
        { at: 0, eyebrow: "On the TV", title: "The TV keeps playing.", sub: "Full 16:9 video, no desktop around it." },
        { at: 56, eyebrow: "On the Mac", title: "You get your Mac back.", sub: "Switch apps, switch spaces. None of it shows up on the TV." },
      ]} /></div>
      <TV w={w} style={{ left: mix(800, 245, leave), top: mix(150, 56, leave) }}><AlpineArt t={t} /></TV>
      <Laptop w={640} style={{ left: 170 - leave * 1000, top: 590, ...(f < 30 ? rise(sp(f, 6), 70) : {}) }}>
        <div style={{ position: "absolute", left: -1440 * swipe, top: 0 }}><Desktop app="Brave"><At x={110} y={70}><BrowserWindow w={1220} h={790} pos={866} paused={1} badge /></At></Desktop></div>
        <div style={{ position: "absolute", left: 1440 * (1 - swipe), top: 0 }}><Desktop app="Notes"><At x={130} y={90}><NotesWindow w={1180} h={730} typed={Math.max(0, (f - 64) * 1.25)} /></At></Desktop></div>
      </Laptop>
      <At x={mix(800, 245, leave)} y={mix(790, 946, leave)} style={{ width: w + 22, textAlign: "center", ...rise(sp(f, 14), 16) }}><TvLabel size={30} /></At>
    </Scene>
  );
};

// ═════════════════════════════ Streams ═══════════════════════════

export const StreamsIntro: SceneFC = ({ dur }) => {
  const f = useCurrentFrame();
  const wins = [{ n: "manual", x: 330, y: 560, r: -7, d: 32, w: 460 }, { n: "casting", x: 1130, y: 560, r: 7, d: 38, w: 460 }, { n: "detected", x: 690, y: 480, r: 0, d: 24, w: 540 }];
  return (
    <Scene dur={dur}>
      <At x={0} y={84} style={{ right: 0 }}><Kinetic size={104} lines={[{ t: "It finds the stream for you." }]} /></At>
      <At x={0} y={226} style={{ right: 0, textAlign: "center", fontSize: 34, color: C.sub, letterSpacing: "-.015em", opacity: tw(f, 18, 32, 0, 1) }}>No DevTools, no copying URLs. Press play and open Beam.</At>
      <At x={0} y={318} style={{ right: 0, display: "flex", justifyContent: "center", gap: 26 }}>
        {["HLS", "MP4", "DASH", "yt-dlp"].map((c, i) => <div key={c} style={rise(sp(f, 26 + i * 8), 30)}><Chip size={42} bg={i ? "#fff" : BLUE} fg={i ? C.ink : "#fff"}>{c}</Chip></div>)}
      </At>
      {wins.map((w) => { const k = sp(f, w.d); return (
        <div key={w.n} style={{ position: "absolute", left: w.x, top: w.y + (1 - k) * 560, transform: `rotate(${w.r * k}deg)`, borderRadius: 18, overflow: "hidden", boxShadow: SHADOW, width: w.w, height: 900 }}><Popup name={w.n} w={w.w} /></div>
      ); })}
    </Scene>
  );
};

/** Copy on the left, a real popup big on the right; the camera may push past the canvas edge. */
const popupScene = (name: "detected" | "manual" | "casting", h: number, copy: Copy[], moves: Move[], rings: Ring[]): SceneFC => ({ dur }) => (
  <Scene dur={dur}>
    <Shot free src={`popup-${name}-hi.png`} iw={768} ih={h} box={{ x: 800, y: 60, w: 1040, h: 960 }} moves={moves} rings={rings} />
    <LeftCopy w={600} items={copy} />
  </Scene>
);

export const Ranked = popupScene("detected", 836, [
  { at: 0, eyebrow: "Detected Streams", title: "Best stream on top.", sub: "HLS master playlists rank ahead of MP4 and DASH." },
  { at: 106, eyebrow: "Playback options", title: "Starts where you are.", sub: "At 14:22 in the tab, 14:22 on the TV." },
  { at: 192, eyebrow: "Playback options", title: "And the tab goes quiet.", sub: "Beam pauses it for you once the cast starts." },
], [{ at: 30, r: [0, 60, 768, 500] }, { at: 98, r: [0, 370, 768, 810] }], [
  { from: 52, to: 100, r: [40, 176, 728, 272] },
  { from: 124, to: 186, r: [40, 506, 728, 574] },
  { from: 206, to: 268, r: [40, 584, 728, 650] },
]);

export const Fallback = popupScene("manual", 988, [
  { at: 0, eyebrow: "Nothing detected?", title: "Cast the whole page.", sub: "Beam hands the page to yt-dlp and plays what it finds. Uses your installed yt-dlp." },
  { at: 108, eyebrow: "Already have a link?", title: "Paste it.", sub: "Auto picks the format, or set it: HLS, Direct MP4, DASH / Remux, yt-dlp." },
], [{ at: 24, r: [0, 420, 768, 988] }], [
  { from: 46, to: 100, r: [28, 674, 740, 742] },
  { from: 126, to: 208, r: [28, 824, 740, 884] },
  { from: 144, to: 208, r: [28, 900, 616, 960] },
]);

// ═════════════════════════════ AuthProxy ═════════════════════════

/** Same URL, two askers: the bare link gets 403; Beam brings the headers and gets 200. */
export const AuthIntro: SceneFC = ({ dur }) => {
  const f = useCurrentFrame();
  const Lane: React.FC<{ y: number; d: number; ok: boolean }> = ({ y, d, ok }) => {
    const go = tw(f, d + 26, d + 48, 0, 1), res = sp(f, d + 50, 13, 190), col = ok ? GREEN : RED;
    return (
      <At x={150} y={y} style={{ width: 1620, height: 290, borderRadius: 40, background: "#fff", boxShadow: SHADOW, ...rise(sp(f, d), 60) }}>
        <At x={44} y={42} style={{ display: "flex", alignItems: "center", gap: 20 }}>
          {ok ? <BeamIcon size={72} /> : <span style={{ width: 72, height: 72, borderRadius: 17, background: "#ececf0", display: "grid", placeItems: "center" }}><Icon d="M8.500 11.500l3-3M9.500 6l1.500-1.500a3.200 3.200 0 0 1 4.500 4.500L14 10.500M10.500 14L9 15.500A3.200 3.200 0 0 1 4.500 11L6 9.500" size={42} color={C.sub} /></span>}
          <div><div style={{ fontSize: 38, fontWeight: 700, letterSpacing: "-.03em" }}>{ok ? "Beam" : "Copied URL"}</div><div style={{ fontFamily: MONO, fontSize: 23, color: C.sub, letterSpacing: "-.03em" }}>GET /live/master.m3u8</div></div>
        </At>
        <At x={44} y={178} style={{ display: "flex", gap: 14 }}>
          {ok ? ["Cookie", "Referer", "User-Agent"].map((h, i) => <div key={h} style={rise(sp(f, d + 10 + i * 6), 20)}><Chip mono size={26} bg="#e8f3ff" fg="#004e9e">{h}</Chip></div>)
            : ["Cookie", "Referer"].map((h, i) => <div key={h} style={rise(sp(f, d + 10 + i * 6), 20)}><Chip mono size={26} bg="#f4f4f6" fg="#8e8e93" style={{ boxShadow: "inset 0 0 0 2px #dcdce1", textDecoration: "line-through" }}>{h}</Chip></div>)}
        </At>
        <svg width="1620" height="290" style={{ position: "absolute", left: 0, top: 0 }}>
          <line x1="700" x2="1010" y1="145" y2="145" stroke="#dde3ec" strokeWidth="8" strokeLinecap="round" />
          <line x1="700" x2={mix(700, 1010, go)} y1="145" y2="145" stroke={ok ? BLUE : "#ff6961"} strokeWidth="8" strokeLinecap="round" opacity={go > 0 ? 1 : 0} />
          <circle cx={mix(700, 1010, go)} cy="145" r="15" fill={ok ? BLUE : "#ff6961"} opacity={go > 0 ? 1 : 0} />
        </svg>
        <At x={1050} y={38} style={{ width: 530, height: 214, borderRadius: 28, overflow: "hidden", background: ok ? "#e6eef9" : "#fff0f0", display: "grid", placeItems: "center", opacity: Math.min(1, 0.35 + res), transform: `scale(${0.94 + 0.06 * res})` }}>
          {ok && <div style={{ position: "absolute", inset: 0, opacity: Math.min(1, res) }}><AlpineArt t={6 + f / 30} /></div>}
          <div style={{ position: "relative", opacity: Math.min(1, res), display: "flex", alignItems: "center", gap: 16, fontSize: 46, fontWeight: 750, letterSpacing: "-.03em", color: ok ? "#fff" : col, padding: "14px 30px", borderRadius: 999, background: ok ? col : "transparent" }}>
            <Icon d={ok ? I.check : I.cross} size={46} w={2.6} />{ok ? "200 OK" : "403 Forbidden"}
          </div>
        </At>
      </At>
    );
  };
  return (
    <Scene dur={dur}>
      <At x={0} y={92} style={{ right: 0 }}><Kinetic size={88} step={3} lines={[{ t: "Works where “copy URL” fails with 403." }]} /></At>
      <At x={0} y={212} style={{ right: 0, textAlign: "center", fontSize: 33, color: C.sub, letterSpacing: "-.015em", opacity: tw(f, 20, 34, 0, 1) }}>Many sites check who's asking. Beam brings the headers Brave already sent.</At>
      <Lane y={316} d={22} ok={false} /><Lane y={650} d={82} ok />
    </Scene>
  );
};

const LOG = [
  { m: "POST", p: "127.0.0.1:48291/api/cast", r: "200 OK", at: 26 },
  { m: "GET", p: "/s/q7Xk…/entry/master.m3u8", r: "200 HLS", at: 82 },
  { m: "GET", p: "/s/q7Xk…/u/k91…/seg_0001.ts", r: "200", at: 98 },
  { m: "GET", p: "/s/m2Vp…/entry/coastal-doc-1080p.mp4", r: "206 Range", at: 148 },
  { m: "GET", p: "/s/9f3c…/remux/index.m3u8", r: "200", at: 214 },
];
/** Control API → tokenized LAN proxy → TV, with the real endpoint paths lighting up as each is explained. */
export const Proxy: SceneFC = ({ dur }) => {
  const f = useCurrentFrame();
  const phase = f < 72 ? 0 : f < 138 ? 1 : f < 204 ? 2 : 3;
  const lit = (i: number) => [[0], [1, 2], [3], [4]][phase].includes(i);
  const Node: React.FC<{ x: number; d: number; t: string; s: string; hot: boolean; children: React.ReactNode }> = ({ x, d, t, s, hot, children }) => (
    <At x={x} y={96} style={{ width: 300, height: 208, borderRadius: 30, background: "#fff", boxShadow: hot ? `0 0 0 4px ${BLUE}, 0 20px 50px -20px ${BLUE}` : SHADOW, textAlign: "center", ...rise(sp(f, d), 40) }}>
      <div style={{ height: 76, display: "grid", placeItems: "center", marginTop: 20 }}>{children}</div>
      <div style={{ fontSize: 28, fontWeight: 700, letterSpacing: "-.03em", marginTop: 8 }}>{t}</div><div style={{ fontFamily: MONO, fontSize: 20, color: C.sub, letterSpacing: "-.04em", marginTop: 4 }}>{s}</div>
    </At>
  );
  return (
    <Scene dur={dur}>
      <LeftCopy w={540} items={[
        { at: 0, eyebrow: "Handoff", title: "It starts on your Mac.", sub: "The control API listens on 127.0.0.1 only and refuses requests from web pages." },
        { at: 72, eyebrow: "LAN proxy", title: "A random link your TV can open.", sub: "Every segment is fetched with your headers. Cookies survive same-site redirects." },
        { at: 138, eyebrow: "MP4", title: "Scrubbing works.", sub: "Byte-range requests pass straight through as 206 Partial Content." },
        { at: 204, eyebrow: "DASH", title: "Remuxed on the fly.", sub: "Your installed ffmpeg writes temporary HLS segments. Stop deletes them." },
      ]} />
      <svg width="1920" height="320" style={{ position: "absolute" }}>
        {[[1000, 1110, phase === 0, 14], [1410, 1520, phase > 0, 20]].map(([a, b, hot, d]) => <g key={String(a)} opacity={tw(f, d as number, (d as number) + 10, 0, 1)}>
          <line x1={(a as number) + 14} x2={(b as number) - 14} y1="200" y2="200" stroke={hot ? BLUE : "#c9d4e4"} strokeWidth="7" strokeLinecap="round" />
          {hot && [0, 1, 2].map((n) => { const t = (f / 26 + n / 3) % 1; return <circle key={n} cx={mix((a as number) + 14, (b as number) - 14, t)} cy="200" r="9" fill="#fff" stroke={BLUE} strokeWidth="4" opacity={Math.sin(t * Math.PI)} />; })}
        </g>)}
      </svg>
      <Node x={700} d={4} t="Brave" s="extension" hot={phase === 0}><Icon d="M3 5.500A1.500 1.500 0 0 1 4.500 4h11A1.500 1.500 0 0 1 17 5.500v9a1.500 1.500 0 0 1-1.500 1.500h-11A1.500 1.500 0 0 1 3 14.500zM3 7.700h14M5.200 5.900h.1M7 5.900h.1" size={70} color="#ff6a2b" w={1.4} /></Node>
      <Node x={1110} d={10} t="Beam" s=":48291 · :48292" hot><BeamIcon size={70} /></Node>
      <Node x={1520} d={16} t="Apple TV" s="AirPlay 2" hot={phase > 0}><Icon d={I.tv} size={76} color={BLUE} w={1.3} /></Node>
      <At x={700} y={356} style={{ width: 1120, height: 600, borderRadius: 30, background: "#16181d", boxShadow: SHADOW, overflow: "hidden", ...rise(sp(f, 12), 60) }}>
        <div style={{ display: "flex", alignItems: "center", gap: 20, height: 62, padding: "0 26px", background: "#22252b", color: "#a9adb6", fontSize: 22, fontWeight: 600 }}>Requests Beam answers</div>
        <div style={{ padding: "20px 18px" }}>
          {LOG.map((l, i) => { const k = sp(f, l.at), on = lit(i); return (
            <div key={l.p} style={{ height: 92, marginBottom: 6, borderRadius: 18, display: "flex", alignItems: "center", gap: 20, padding: "0 22px", fontFamily: MONO, fontSize: 28, letterSpacing: "-.045em",
              background: on ? "rgba(10,132,255,.24)" : "transparent", boxShadow: on ? `inset 0 0 0 2px ${BLUE}` : "none", ...rise(k, 22), opacity: Math.min(1, k * 1.4) * (on ? 1 : 0.5) }}>
              <span style={{ width: 74, color: l.m === "POST" ? "#ffb454" : "#6cb8ff", fontWeight: 700 }}>{l.m}</span>
              <span style={{ flex: 1, color: "#f1f2f5", whiteSpace: "nowrap" }}>{l.p}</span>
              <span style={{ color: "#57d97b", fontWeight: 700, whiteSpace: "nowrap", opacity: tw(f, l.at + 10, l.at + 18, 0, 1) }}>{l.r}</span>
            </div>
          ); })}
        </div>
      </At>
    </Scene>
  );
};

export const Casting = popupScene("casting", 1050, [
  { at: 0, eyebrow: "In the popup", title: "See what's playing.", sub: "Status, title, and how much Beam has sent so far." },
  { at: 104, eyebrow: "In control", title: "Show it, or stop it.", sub: "Show opens the player window. Stop ends the session and its links." },
], [{ at: 26, r: [0, 0, 768, 500] }], [
  { from: 48, to: 100, r: [146, 126, 412, 158] },
  { from: 64, to: 100, r: [50, 226, 338, 262] },
  { from: 122, to: 186, r: [498, 218, 606, 270] },
  { from: 134, to: 186, r: [618, 218, 716, 270] },
]);

// ═════════════════════════════ NoMirror ══════════════════════════

/** Both Macs do the same things at the same time. Only one TV shows them. */
export const Contrast: SceneFC = ({ dur }) => {
  const f = useCurrentFrame();
  const swipe = tw(f, 78, 102, 0, 1), alert = sp(f, 146) * tw(f, 226, 238, 1, 0);
  const pos = 862 + f / 30;
  const Mac: React.FC<{ paused: number }> = ({ paused }) => (<>
    <div style={{ position: "absolute", left: -1440 * swipe, top: 0 }}><Desktop app="Brave"><At x={110} y={70}><BrowserWindow w={1220} h={790} pos={paused ? 866 : pos} paused={paused} /></At></Desktop></div>
    <div style={{ position: "absolute", left: 1440 * (1 - swipe), top: 0 }}><Desktop app="Notes"><At x={130} y={90}><NotesWindow w={1180} h={730} typed={Math.max(0, f - 104)} /></At></Desktop></div>
    <Banner k={alert} />
  </>);
  const Col: React.FC<{ x: number; d: number; good: boolean }> = ({ x, d, good }) => {
    const notes = good ? [["Only the video", 56], ["Still only the video", 104], ["No alerts on the TV", 160]] : [["Black bars at the sides", 56], ["App switch: on the TV", 104], ["Alerts: on the TV", 160]];
    return (
      <At x={x} y={0} style={{ width: 820, height: 1080 }}>
        <div style={{ position: "absolute", top: 176, left: 0, right: 0, textAlign: "center", fontSize: 38, fontWeight: 700, letterSpacing: "-.03em", color: good ? C.accent : C.sub, ...rise(sp(f, d), 20) }}>{good ? "Beam · Native AirPlay 2" : "Screen Mirroring"}</div>
        <TV w={770} glow={good} stand={false} style={{ left: 17, top: 246, ...rise(sp(f, d + 4), 60) }}>
          {good ? <AlpineArt t={pos - 855} /> : <div style={{ display: "flex", justifyContent: "center", background: "#000", height: "100%" }}>
            <div style={{ width: 693, height: 433, overflow: "hidden", position: "relative" }}><div style={{ transform: `scale(${693 / 1440})`, transformOrigin: "0 0", width: 1440, height: 900, position: "relative" }}><Mac paused={0} /></div></div></div>}
        </TV>
        <Laptop w={390} style={{ left: 42, top: 758, ...rise(sp(f, d + 10), 60) }}><Mac paused={good ? 1 : 0} /></Laptop>
        <div style={{ position: "absolute", left: 480, top: 774, display: "flex", flexDirection: "column", gap: 20 }}>
          {notes.map(([t, at]) => { const k = sp(f, at as number); return <div key={t} style={{ display: "flex", alignItems: "center", gap: 14, fontSize: 30, fontWeight: 650, letterSpacing: "-.025em", color: C.ink, whiteSpace: "nowrap", ...rise(k, 16) }}>
            <span style={{ width: 42, height: 42, borderRadius: "50%", background: good ? GREEN : RED, display: "grid", placeItems: "center", color: "#fff" }}><Icon d={good ? I.check : I.cross} size={28} w={2.600} /></span>{t}</div>; })}
        </div>
      </At>
    );
  };
  return (
    <Scene dur={dur}>
      <At x={0} y={62} style={{ right: 0 }}><Kinetic size={78} step={3} lines={[{ t: "AirPlay the video, not your whole screen." }]} /></At>
      <Col x={100} d={10} good={false} /><Col x={1000} d={18} good />
      <div style={{ position: "absolute", left: 959, top: 190, width: 2, height: 790, background: "rgba(0,0,0,.1)" }} />
    </Scene>
  );
};

/** Beam on the desktop: pick the TV, then find everything in the menu-bar menu. */
export const MenuBar: SceneFC = ({ dur }) => {
  const f = useCurrentFrame();
  const S = 1.9, OPEN = 40, PICK = 92, MENU = 134;
  const state: BeamState = f >= PICK + 8 ? "airplaying" : "loaded";
  const W = 1120, wx = 150, wy = 180, bx = wx + 391 * S, by = wy + 50 * S;
  const o = sp(f, OPEN, 18, 210) * tw(f, PICK + 10, PICK + 18, 1, 0), m = sp(f, MENU, 20, 240), on = tw(f, PICK + 14, PICK + 34, 0, 1);
  const icon: [number, number] = [W - 418, 26];
  return (
    <Scene dur={dur}>
      <LeftCopy w={540} items={[
        { at: 0, eyebrow: "Apple's own picker", title: "Choose your TV.", sub: "Works with tvOS 26+ and HomePod Home Theater groups." },
        { at: PICK + 10, eyebrow: "Menu bar", title: "Then it stays out of the way.", sub: "No Dock clutter. Show the player or stop AirPlay from the menu bar." },
      ]} />
      <div style={{ position: "absolute", left: 700, top: 120, width: W, height: 840, borderRadius: 28, overflow: "hidden", boxShadow: SHADOW, background: "linear-gradient(150deg,#7fb4ea 0%,#a9c9f2 40%,#e9d7ea 75%,#f6cdb8 100%)", ...rise(sp(f, 2), 40) }}>
        <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: 52, background: "rgba(255,255,255,.62)" }} />
        <div style={{ position: "absolute", right: 28, top: 0, height: 52, display: "flex", alignItems: "center", gap: 26, fontSize: 25, fontWeight: 500 }}>
          <Icon d="M2.500 6.500h13a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1h-13a1 1 0 0 1-1-1v-5a1 1 0 0 1 1-1zM4 9v2h7V9zM18.500 9v2" size={34} w={1.500} />
          <Icon d="M2.500 8a11 11 0 0 1 15 0M5.200 11a7 7 0 0 1 9.600 0M8 13.800a3 3 0 0 1 4 0" size={32} w={1.900} />Sat 8:14 PM</div>
        <div style={{ position: "absolute", left: icon[0] - 32, top: 0, width: 64, height: 52, borderRadius: 10, display: "grid", placeItems: "center", background: f >= MENU ? "rgba(0,0,0,.15)" : "transparent" }}><AirPlayGlyph size={36} /></div>
        <At x={wx} y={wy} style={rise(sp(f, 6), 40)}><BeamWindow state={state} pos={862 + f / 30} s={S} open={f >= OPEN && f < PICK + 10} /></At>
        <div style={{ position: "absolute", left: bx - 330, top: by + 38, opacity: Math.min(1, o * 1.5), transform: `scale(${0.85 + 0.15 * o})`, transformOrigin: "70% 0" }}><RoutePicker s={1.8} hover={f > PICK - 12 ? 0 : -1} picked={f >= PICK ? 0 : -1} /></div>
        <div style={{ position: "absolute", left: icon[0] - 32, top: 58, opacity: Math.min(1, m * 1.6), transform: `scale(${0.94 + 0.06 * m})`, transformOrigin: "0 0" }}><BeamMenu s={1.75} hover={f > MENU + 34 ? "Show Player Window" : undefined} /></div>
        <Cursor size={46} path={[{ at: 10, x: 520, y: 560 }, { at: OPEN - 4, x: bx, y: by }, { at: PICK - 6, x: bx - 60, y: by + 86 }, { at: MENU - 4, x: icon[0], y: icon[1] }, { at: MENU + 46, x: icon[0] + 230, y: 142 }]} clicks={[OPEN, PICK, MENU]} />
      </div>
      <TV w={540} on={on} stand={false} style={{ left: 1300, top: 676, opacity: tw(f, PICK + 14, PICK + 24, 0, 1), transform: `translateY(${tw(f, PICK + 14, PICK + 34, 60, 0)}px)` }}><AlpineArt t={7 + f / 30} /></TV>
    </Scene>
  );
};

/** Close Beam's window: it tucks into the menu bar, the TV plays on, and you get on with something else. */
export const Multitask: SceneFC = ({ dur }) => {
  const f = useCurrentFrame();
  const CLOSE = 44, k = tw(f, CLOSE + 2, CLOSE + 22, 0, 1), code = sp(f, CLOSE + 26);
  const wx = 380, wy = 170, S = 1.75;
  return (
    <Scene dur={dur}>
      <Brand />
      <At x={300} y={104} style={{ height: 200 }}><Captions width={1320} align="center" items={[
        { at: 0, title: "Close the window.", sub: "Beam tucks into the menu bar. The TV plays on." },
        { at: CLOSE + 40, title: "Get on with something else.", sub: "The TV shows the video and nothing else from your Mac." },
      ]} /></At>
      <Laptop w={800} style={{ left: 110, top: 400, ...rise(sp(f, 4), 70) }}>
        <Desktop app={f > CLOSE + 26 ? "Editor" : "Beam"} beamOn={f > CLOSE + 12 && f < CLOSE + 40}>
          {f > CLOSE + 26 && <div style={{ position: "absolute", left: 120, top: 90, ...rise(code, 60) }}><CodeWindow w={1200} h={730} typed={Math.max(0, (f - CLOSE - 40) * 2.900)} /></div>}
          {k < 1 && <div style={{ position: "absolute", left: mix(wx, 1238, k), top: mix(wy, 17, k), transform: `scale(${1 - 0.95 * k})`, transformOrigin: "0 0", opacity: 1 - k * k }}><BeamWindow state="airplaying" pos={0} s={S} /></div>}
          <Cursor size={54} hideAt={CLOSE + 24} path={[{ at: 8, x: 900, y: 640 }, { at: CLOSE - 4, x: wx + 16 * S, y: wy + 14 * S }]} clicks={[CLOSE]} />
        </Desktop>
      </Laptop>
      <TV w={840} style={{ left: 1000, top: 394, ...rise(sp(f, 8), 70) }}><AlpineArt t={12 + f / 30} /></TV>
      <At x={1000} y={930} style={{ width: 858, textAlign: "center", ...rise(sp(f, 18), 16) }}><TvLabel size={30} /></At>
    </Scene>
  );
};
