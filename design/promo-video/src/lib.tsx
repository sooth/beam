import React from "react";
import { AbsoluteFill, Easing, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { BRAND } from "./brand";

// Shared promo-video pieces (1920×1080 @ 30fps): backdrop, fading scenes, cross-fading captions,
// a screenshot "camera" with highlight rings, step pills, and an end card. Product specifics live in
// brand.ts. Screenshots must come from fake/demo data — never a real account.

export const C = BRAND.colors;
export const FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Display", system-ui, sans-serif';
export const ease = Easing.bezier(0.2, 0.8, 0.2, 1);
export const tw = (f: number, a: number, b: number, from: number, to: number) =>
  interpolate(f, [a, b], [from, to], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: ease });

// ── Shared bits ──────────────────────────────────────────────────
export const Backdrop: React.FC = () => (
  <AbsoluteFill style={{
    background: `radial-gradient(48% 62% at 96% 8%, rgba(10,132,255,.20), transparent 70%),
      radial-gradient(46% 60% at 6% 100%, rgba(90,170,255,.20), transparent 70%),
      radial-gradient(60% 60% at 40% -10%, rgba(255,255,255,.9), transparent 70%), ${C.bg}`,
  }} />
);

/** Fades a scene in over its first frames and out over its last. */
export const Scene: React.FC<{ dur: number; children: React.ReactNode }> = ({ dur, children }) => {
  const f = useCurrentFrame();
  const o = Math.min(tw(f, 0, 14, 0, 1), tw(f, dur - 12, dur, 1, 0));
  return <AbsoluteFill style={{ opacity: o, transform: `translateY(${tw(f, 0, 14, 24, 0)}px)` }}>{children}</AbsoluteFill>;
};

export const Brand: React.FC = () => (
  <div style={{ position: "absolute", left: 100, top: 64, display: "flex", alignItems: "center", gap: 14, fontFamily: FONT }}>
    <Img src={staticFile(BRAND.icon)} style={{ width: 44, height: 44, borderRadius: 10 }} />
    <span style={{ fontSize: 28, fontWeight: 600, color: C.ink, letterSpacing: "-0.02em" }}>{BRAND.name}</span>
  </div>
);

export type Copy = { at: number; eyebrow?: string; title: string; sub?: string };

/** Left-column copy that cross-fades between captions at their `at` frames. */
export const Captions: React.FC<{ items: Copy[]; width: number; top?: number; align?: "left" | "center" }> = ({ items, width, top = 0, align = "left" }) => {
  const f = useCurrentFrame();
  return (
    <div style={{ position: "relative", width, height: "100%" }}>
      {items.map((c, i) => {
        const next = items[i + 1]?.at;
        const o = Math.min(tw(f, c.at, c.at + 14, 0, 1), next === undefined ? 1 : tw(f, next - 10, next, 1, 0));
        return (
          <div key={i} style={{ position: "absolute", top, left: 0, right: 0, opacity: o, textAlign: align,
            transform: `translateY(${tw(f, c.at, c.at + 16, 18, 0)}px)`, fontFamily: FONT }}>
            {c.eyebrow && <div style={{ fontSize: 26, fontWeight: 600, color: C.accent, letterSpacing: "-0.01em", marginBottom: 14 }}>{c.eyebrow}</div>}
            <div style={{ fontSize: 60, fontWeight: 700, color: C.ink, letterSpacing: "-0.04em", wordSpacing: "0.06em", lineHeight: 1.05 }}>{c.title}</div>
            {c.sub && <div style={{ fontSize: 28, color: C.sub, lineHeight: 1.4, marginTop: 22, letterSpacing: "-0.015em" }}>{c.sub}</div>}
          </div>
        );
      })}
    </div>
  );
};

// ── Screenshot with a camera and highlight rings ─────────────────
export type Rect = [number, number, number, number]; // x0, y0, x1, y1 in image pixels
export type Move = { at: number; dur?: number; r: Rect };
export type Ring = { from: number; to: number; r: Rect };

export const Shot: React.FC<{ src: string; iw: number; ih: number; box: { x: number; y: number; w: number; h: number };
  moves: Move[]; rings?: Ring[]; free?: boolean }> = ({ src, iw, ih, box, moves, rings = [], free }) => {
  const f = useCurrentFrame();
  // Region the camera frames right now: walk the moves, easing from the previous region.
  let r: Rect = [0, 0, iw, ih];
  for (const m of moves) {
    const d = m.dur ?? 30;
    if (f <= m.at) break;
    const t = tw(f, m.at, m.at + d, 0, 1);
    r = r.map((v, i) => v + (m.r[i] - v) * t) as Rect;
  }
  const [x0, y0, x1, y1] = r;
  const s = Math.min(box.w / (x1 - x0), box.h / (y1 - y0));
  const tx = box.w / 2 - s * (x0 + x1) / 2;
  const ty = box.h / 2 - s * (y0 + y1) / 2;
  return (
    <div style={{ position: "absolute", left: box.x, top: box.y, width: box.w, height: box.h,
      filter: "drop-shadow(0 30px 40px rgba(0,0,0,.28)) drop-shadow(0 0 1px rgba(0,0,0,.4))" }}>
      <div style={{ width: "100%", height: "100%", overflow: free ? "visible" : "hidden", borderRadius: 22, position: "relative" }}>
        <div style={{ position: "absolute", left: 0, top: 0, width: iw, height: ih, transformOrigin: "0 0",
          transform: `translate(${tx}px, ${ty}px) scale(${s})` }}>
          <Img src={staticFile(src)} style={{ width: iw, height: ih, display: "block", borderRadius: free ? 20 : 0 }} />
          {rings.map((g, i) => {
            const o = Math.min(tw(f, g.from, g.from + 10, 0, 1), tw(f, g.to - 8, g.to, 1, 0));
            const pop = tw(f, g.from, g.from + 14, 1.06, 1);
            const [a, b, c, d] = g.r, pad = 6 / s;
            return (
              <div key={i} style={{ position: "absolute", left: a - pad, top: b - pad, width: c - a + 2 * pad, height: d - b + 2 * pad,
                opacity: o, transform: `scale(${pop})`, border: `${5 / s}px solid ${C.ring}`, borderRadius: 16 / s,
                boxShadow: `0 0 ${28 / s}px ${C.ring}8c, inset 0 0 ${18 / s}px ${C.ring}2e` }} />
            );
          })}
        </div>
      </div>
    </div>
  );
};


/** Brand mark + left-column captions + a screenshot on the right: the standard shot layout. */
export const ShotScene: React.FC<{ dur: number; copy: Copy[]; src: string; iw?: number; ih?: number;
  moves?: Move[]; rings?: Ring[]; textW?: number; box?: { x: number; y: number; w: number; h: number }; extra?: React.ReactNode }> =
  ({ dur, copy, src, iw = BRAND.captureW, ih = BRAND.captureH, moves = [], rings = [], textW = 540, box = { x: 700, y: 170, w: 1120, h: 740 }, extra }) => (
  <Scene dur={dur}>
    <Brand />
    {extra}
    <div style={{ position: "absolute", left: 100, top: 300, height: 560 }}>
      <Captions width={textW} items={copy} />
    </div>
    <Shot src={src} iw={iw} ih={ih} box={box} moves={moves} rings={rings} />
  </Scene>
);

/** Row of step pills with the current one lit (used by the day-in-the-life video). */
export const Steps: React.FC<{ steps: string[]; active: number }> = ({ steps, active }) => (
  <div style={{ position: "absolute", right: 100, top: 66, display: "flex", gap: 10, fontFamily: FONT }}>
    {steps.map((s, i) => (
      <span key={s} style={{ fontSize: 22, fontWeight: 600, padding: "8px 18px", borderRadius: 999, letterSpacing: "-0.01em",
        color: i === active ? "#fff" : i < active ? C.ink : C.faint,
        background: i === active ? C.accent : i < active ? "#e3e3e8" : "rgba(255,255,255,.7)" }}>{i + 1}. {s}</span>
    ))}
  </div>
);

/** Closing card: icon, kicker, title, call-to-action pill + site (all from brand.ts). */
export const EndCard: React.FC<{ dur: number; kicker: string; title: string }> = ({ dur, kicker, title }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const k = spring({ frame: f - 4, fps, config: { damping: 14, stiffness: 140 } });
  const up = (d: number) => ({ opacity: tw(f, d, d + 14, 0, 1), transform: `translateY(${tw(f, d, d + 16, 20, 0)}px)` });
  return (
    <Scene dur={dur}>
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", fontFamily: FONT, textAlign: "center" }}>
        <Img src={staticFile(BRAND.icon)} style={{ width: 190, height: 190, borderRadius: 42, transform: `scale(${0.6 + 0.4 * k})`,
          opacity: k, filter: "drop-shadow(0 16px 26px rgba(0,0,0,.25))" }} />
        <div style={{ ...up(12), marginTop: 36, fontSize: 30, fontWeight: 600, color: C.accent }}>{kicker}</div>
        <div style={{ ...up(18), marginTop: 10, fontSize: 96, fontWeight: 700, color: C.ink, letterSpacing: "-0.045em" }}>{title}</div>
        <div style={{ ...up(30), marginTop: 40, display: "flex", gap: 28, alignItems: "center" }}>
          <span style={{ background: C.cta, color: "#fff", fontSize: 30, padding: "16px 32px", borderRadius: 999 }}>{BRAND.cta}</span>
          <span style={{ fontSize: 30, color: C.ink, fontWeight: 500 }}>{BRAND.site}</span>
        </div>
      </AbsoluteFill>
    </Scene>
  );
};
