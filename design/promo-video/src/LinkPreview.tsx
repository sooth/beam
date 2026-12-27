import React from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { BRAND } from "./brand";
import { AirPlayGlyph, BeamIcon, BLUE, Chip, GREEN, I, Icon, MONO, RED, rise, sp } from "./components";
import { C, FONT, Scene, tw } from "./lib";
import { SceneFC, timeline } from "./scenes";

// og:video for iMessage link previews. 1600×840 = the OG card's 1200×630 shape. In a ~260 pt bubble 1 px ≈ 0.16 pt,
// so headlines are 112–128 px and nothing meant to be read is under 46 px. No screenshots or windows.

const Beat: React.FC<{ dur: number; eyebrow?: string; lines: string[]; size?: number; children?: React.ReactNode }> = ({ dur, eyebrow, lines, size = 120, children }) => {
  const f = useCurrentFrame();
  return (
    <Scene dur={dur}>
      <AbsoluteFill style={{ fontFamily: FONT, flexDirection: "row", alignItems: "center", padding: "0 70px", gap: 40 }}>
        <div style={{ flex: "0 0 710px" }}>
          {eyebrow && <div style={{ fontSize: 58, fontWeight: 700, color: C.accent, letterSpacing: "-0.03em", marginBottom: 18, whiteSpace: "nowrap", ...rise(sp(f, 0)) }}>{eyebrow}</div>}
          {lines.map((l, i) => <div key={i} style={{ fontSize: size, fontWeight: 800, lineHeight: 1.0, letterSpacing: "-0.05em", wordSpacing: "0.08em", color: C.ink, whiteSpace: "nowrap", ...rise(sp(f, 3 + i * 5)) }}>{l}</div>)}
        </div>
        <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 34 }}>{children}</div>
      </AbsoluteFill>
    </Scene>
  );
};
const Pop: React.FC<{ d: number; children: React.ReactNode }> = ({ d, children }) => { const f = useCurrentFrame(); return <div style={rise(sp(f, d), 26)}>{children}</div>; };

const What: SceneFC = ({ dur }) => (
  <Beat dur={dur} lines={["AirPlay from", "Brave. Not", "your screen."]} size={116}>
    <Pop d={6}><BeamIcon size={360} style={{ filter: "drop-shadow(0 26px 40px rgba(20,50,100,.4))" }} /></Pop>
    <Pop d={16}><Chip size={72}>Beam</Chip></Pop>
  </Beat>
);

const Finds: SceneFC = ({ dur }) => {
  const f = useCurrentFrame();
  const press = f >= 50 && f < 57 ? 0.93 : 1;
  return (
    <Beat dur={dur} eyebrow="One click" lines={["Finds the", "stream."]} size={128}>
      <div style={{ display: "flex", gap: 22 }}>{["HLS", "MP4", "DASH"].map((t, i) => <Pop key={t} d={10 + i * 7}><Chip size={66} style={{ padding: "22px 36px" }}>{t}</Chip></Pop>)}</div>
      <Pop d={32}><div style={{ position: "relative", transform: `scale(${press})` }}>
        <div style={{ position: "absolute", inset: 0, borderRadius: 999, boxShadow: `0 0 0 ${tw(f, 54, 76, 0, 44)}px ${BLUE}`, opacity: f > 54 ? tw(f, 54, 76, 0.45, 0) : 0 }} />
        <Chip size={104} bg={C.accent} fg="#fff" style={{ padding: "34px 64px", position: "relative" }}><AirPlayGlyph size={116} w={1.7} />AirPlay</Chip></div></Pop>
    </Beat>
  );
};

const Resume: SceneFC = ({ dur }) => {
  const f = useCurrentFrame();
  const on = tw(f, 38, 50, 0, 1);
  return (
    <Beat dur={dur} lines={["Start right", "where you", "paused."]} size={124}>
      <Pop d={10}><Chip size={150} style={{ padding: "36px 80px", fontVariantNumeric: "tabular-nums" }}>14:22</Chip></Pop>
      <Pop d={24}><div style={{ display: "flex", alignItems: "center", gap: 32, fontSize: 60, fontWeight: 700, letterSpacing: "-.03em", color: C.ink }}>Pause tab
        <span style={{ width: 176, height: 102, borderRadius: 51, background: on > 0.5 ? BLUE : "#c9c9cf", position: "relative" }}><span style={{ position: "absolute", top: 9, left: 9 + 74 * on, width: 84, height: 84, borderRadius: "50%", background: "#fff", boxShadow: "0 4px 10px rgba(0,0,0,.25)" }} /></span></div></Pop>
    </Beat>
  );
};

const Auth: SceneFC = ({ dur }) => {
  const f = useCurrentFrame();
  const swap = sp(f, 46);
  return (
    <Beat dur={dur} eyebrow="No more 403" lines={["Works behind", "a login."]} size={112}>
      <div style={{ display: "grid", placeItems: "center" }}>
        <div style={{ gridArea: "1/1", opacity: tw(f, 42, 50, 1, 0) }}><Pop d={10}><div style={{ position: "relative" }}><Chip size={150} bg="#fff0f0" fg={RED} style={{ padding: "30px 80px" }}>403</Chip>
          <div style={{ position: "absolute", left: "12%", top: "50%", height: 16, marginTop: -8, width: `${76 * tw(f, 26, 38, 0, 1)}%`, borderRadius: 8, background: RED, transform: "rotate(-9deg)" }} /></div></Pop></div>
        <div style={{ gridArea: "1/1", ...rise(swap, 20) }}><Chip size={118} bg={GREEN} fg="#fff" style={{ padding: "42px 64px" }}><Icon d={I.check} size={120} w={2.6} />200 OK</Chip></div>
      </div>
      <div style={{ display: "flex", gap: 22 }}>{["Cookie", "Referer"].map((t, i) => <Pop key={t} d={24 + i * 7}><Chip size={62} bg="#e3f0ff" fg="#004e9e" style={{ fontFamily: MONO }}>{t}</Chip></Pop>)}</div>
    </Beat>
  );
};

const Rooms: SceneFC = ({ dur }) => (
  <Beat dur={dur} eyebrow="Native AirPlay 2" lines={["Keep your", "Mac free."]} size={126}>
    <Pop d={10}><Chip size={56} bg={C.accent} fg="#fff" style={{ padding: "32px 40px" }}><Icon d={I.tv} size={74} w={1.8} />Living Room Apple TV</Chip></Pop>
    <Pop d={20}><Chip size={56} style={{ padding: "32px 40px" }}><Icon d={I.homepods} size={74} w={1.6} color={C.accent} />Home Theater</Chip></Pop>
  </Beat>
);

const Why: SceneFC = ({ dur }) => (
  <Beat dur={dur} lines={["Mac to TV,", "all on your", "own LAN."]} size={120}>
    {["Free", "Notarized", "Open source"].map((t, i) => <Pop key={t} d={8 + i * 7}><Chip size={70}><Icon d={I.check} size={72} color={GREEN} w={2.6} />{t}</Chip></Pop>)}
    <Pop d={32}><div style={{ fontSize: 58, fontWeight: 700, color: C.accent, letterSpacing: "-.03em", marginTop: 6 }}>{BRAND.site}</div></Pop>
  </Beat>
);

export const [LinkPreviewEl, LINK_PREVIEW] = timeline([[What, 85], [Finds, 90], [Resume, 85], [Auth, 95], [Rooms, 82], [Why, 95]]);
export const LinkPreview: React.FC = () => <>{LinkPreviewEl}</>;
