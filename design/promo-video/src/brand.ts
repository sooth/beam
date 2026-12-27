// Per-product settings — edit this first in every new promo project (new-project.sh fills the
// first four from its arguments). Colors are by ROLE, so re-theming never touches lib.tsx.
export const BRAND = {
  name: "Beam",          // shown next to the icon in the corner of every screenshot scene
  icon: "icon.png",              // in public/ (square, ≥256 px — the app/site icon)
  cta: "Download free",          // end-card pill, e.g. "Free on the Mac App Store", "Try it free"
  site: "beam.dmalson.com",           // end-card URL text
  // Capture size in PIXELS. Every Shot rect ([x0,y0,x1,y1]) is in this space.
  //   Beam popup: 384 pt @2x = 768 wide (height varies per shot; -hi.png files are 4x of the same layout)
  captureW: 768,
  captureH: 836,
  colors: {
    bg: "#f5f5f7",       // canvas
    ink: "#1d1d1f",      // titles
    sub: "#6e6e73",      // supporting lines
    faint: "#86868b",    // upcoming step pills, meta text
    ring: "#ff9f0a",     // highlight rings: orange reads better than blue against Beam's blue buttons
    accent: "#0071e3",   // eyebrows, kickers
    cta: "#0071e3",      // end-card call-to-action pill
  },
};
