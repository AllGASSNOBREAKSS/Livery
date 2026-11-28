export type Category = "Glass" | "Dark" | "Light" | "Vivid" | "Retro" | "Editorial"
export const CATEGORIES: Category[] = ["Glass", "Dark", "Light", "Vivid", "Retro", "Editorial"]

export type FontId = "geist" | "space" | "jetbrains" | "instrument" | "playfair" | "press" | "vt323" | "syne" | "orbitron" | "fraunces" | "plex" | "outfit" | "caveat"
export const FONTS: Record<FontId, { label: string; css: string }> = {
  geist: { label: "Geist", css: '"Geist Variable", system-ui, sans-serif' },
  space: { label: "Space Grotesk", css: '"Space Grotesk", sans-serif' },
  outfit: { label: "Outfit", css: '"Outfit", sans-serif' },
  syne: { label: "Syne", css: '"Syne", sans-serif' },
  instrument: { label: "Instrument Serif", css: '"Instrument Serif", serif' },
  playfair: { label: "Playfair Display", css: '"Playfair Display", serif' },
  fraunces: { label: "Fraunces", css: '"Fraunces", serif' },
  jetbrains: { label: "JetBrains Mono", css: '"JetBrains Mono", monospace' },
  plex: { label: "IBM Plex Mono", css: '"IBM Plex Mono", monospace' },
  vt323: { label: "VT323", css: '"VT323", monospace' },
  press: { label: "Press Start 2P", css: '"Press Start 2P", monospace' },
  orbitron: { label: "Orbitron", css: '"Orbitron", sans-serif' },
  caveat: { label: "Caveat", css: '"Caveat", cursive' },
}

export type Effect = "grain" | "scanlines" | "grid" | "vignette" | "glow"

export type Theme = {
  id: string
  name: string
  cat: Category
  /** CSS background for the dashboard (used when the wallpaper is set to "theme") */
  wall: string
  /** glass tint as "r,g,b" and default alpha 0..1 */
  glass: string
  alpha: number
  blur: number
  text: string
  muted: string
  accent: string
  /** text colour on top of accent */
  onAccent: string
  font: FontId
  radius: number
  effects?: Effect[]
  light?: boolean
}

const rg = (...s: string[]) => s.join(",")

export const THEMES: Theme[] = [
  // Glass
  { id: "clear", name: "Clear", cat: "Glass", wall: rg("radial-gradient(60% 80% at 20% 20%,#5a5a5a,transparent)", "radial-gradient(50% 60% at 85% 80%,#3d3300,transparent)", "#0b0b0b"), glass: "255,255,255", alpha: .06, blur: 14, text: "#ffffff", muted: "rgba(255,255,255,.62)", accent: "#F5D30A", onAccent: "#111", font: "geist", radius: 16 },
  { id: "frost", name: "Frost", cat: "Glass", wall: rg("radial-gradient(70% 70% at 70% 20%,#8fa3b8,transparent)", "radial-gradient(60% 60% at 20% 90%,#3b4c60,transparent)", "#1a2129"), glass: "255,255,255", alpha: .18, blur: 28, text: "#ffffff", muted: "rgba(255,255,255,.7)", accent: "#ffffff", onAccent: "#111", font: "geist", radius: 20 },
  { id: "smoke", name: "Smoke", cat: "Glass", wall: rg("radial-gradient(70% 60% at 50% 0%,#6b6b6b,transparent)", "#141414"), glass: "38,38,38", alpha: .48, blur: 20, text: "#ededed", muted: "rgba(237,237,237,.6)", accent: "#d9d9d9", onAccent: "#111", font: "geist", radius: 14 },
  { id: "onyx", name: "Onyx", cat: "Glass", wall: rg("radial-gradient(40% 50% at 80% 20%,#2a2a2a,transparent)", "#000"), glass: "6,6,6", alpha: .62, blur: 18, text: "#f5f5f5", muted: "rgba(245,245,245,.55)", accent: "#F5D30A", onAccent: "#111", font: "geist", radius: 12 },
  { id: "daylight", name: "Daylight", cat: "Glass", light: true, wall: rg("radial-gradient(60% 60% at 30% 20%,#ffffff,transparent)", "radial-gradient(60% 60% at 80% 90%,#f5e38a,transparent)", "#dcdcdc"), glass: "255,255,255", alpha: .6, blur: 24, text: "#0a0a0a", muted: "rgba(0,0,0,.55)", accent: "#0a0a0a", onAccent: "#fff", font: "geist", radius: 18 },
  { id: "chrome", name: "Liquid Chrome", cat: "Glass", wall: rg("conic-gradient(from 210deg at 60% 40%,#e9e9e9,#6d6d6d,#f7f7f7,#3a3a3a,#cfcfcf,#e9e9e9)"), glass: "20,20,20", alpha: .42, blur: 26, text: "#ffffff", muted: "rgba(255,255,255,.7)", accent: "#ffffff", onAccent: "#000", font: "outfit", radius: 22, effects: ["glow"] },
  { id: "prism-ice", name: "Prism Ice", cat: "Glass", wall: rg("radial-gradient(50% 60% at 15% 20%,#9be7ff,transparent)", "radial-gradient(45% 55% at 85% 30%,#d6b8ff,transparent)", "radial-gradient(60% 60% at 60% 100%,#fff3b0,transparent)", "#20262e"), glass: "255,255,255", alpha: .14, blur: 30, text: "#ffffff", muted: "rgba(255,255,255,.72)", accent: "#ffffff", onAccent: "#111", font: "geist", radius: 22 },
  { id: "amber-glass", name: "Amber Glass", cat: "Glass", wall: rg("radial-gradient(60% 70% at 70% 80%,#c88a00,transparent)", "#0d0a02"), glass: "10,9,4", alpha: .5, blur: 18, text: "#F5D30A", muted: "rgba(245,211,10,.6)", accent: "#F5D30A", onAccent: "#111", font: "space", radius: 14, effects: ["glow"] },
  // Dark
  { id: "midnight", name: "Midnight", cat: "Dark", wall: rg("radial-gradient(70% 60% at 50% 0%,#1b2a4a,transparent)", "#05070d"), glass: "8,12,22", alpha: .6, blur: 16, text: "#e8eefc", muted: "rgba(232,238,252,.55)", accent: "#8ab4ff", onAccent: "#05070d", font: "geist", radius: 14 },
  { id: "obsidian-gold", name: "Obsidian Gold", cat: "Dark", wall: rg("radial-gradient(40% 40% at 75% 25%,#3d2f00,transparent)", "repeating-linear-gradient(135deg,#0b0b0b 0 18px,#0e0e0e 18px 36px)"), glass: "0,0,0", alpha: .7, blur: 12, text: "#f3e7b4", muted: "rgba(243,231,180,.55)", accent: "#d4af37", onAccent: "#000", font: "fraunces", radius: 8 },
  { id: "graphite", name: "Graphite", cat: "Dark", wall: rg("linear-gradient(160deg,#2b2b2e,#151517)"), glass: "30,30,33", alpha: .7, blur: 10, text: "#e4e4e7", muted: "rgba(228,228,231,.5)", accent: "#a1a1aa", onAccent: "#000", font: "geist", radius: 10 },
  { id: "tokyo", name: "Tokyo Night", cat: "Dark", wall: rg("radial-gradient(60% 60% at 20% 30%,#7aa2f7,transparent)", "radial-gradient(50% 50% at 85% 75%,#bb9af7,transparent)", "#1a1b26"), glass: "26,27,38", alpha: .62, blur: 18, text: "#c0caf5", muted: "rgba(192,202,245,.6)", accent: "#7aa2f7", onAccent: "#1a1b26", font: "jetbrains", radius: 12 },
  { id: "nord", name: "Nord Night", cat: "Dark", wall: rg("radial-gradient(60% 60% at 70% 20%,#5e81ac,transparent)", "#2e3440"), glass: "46,52,64", alpha: .62, blur: 16, text: "#eceff4", muted: "rgba(236,239,244,.6)", accent: "#88c0d0", onAccent: "#2e3440", font: "geist", radius: 12 },
  { id: "dracula", name: "Dracula", cat: "Dark", wall: rg("radial-gradient(55% 55% at 25% 25%,#bd93f9,transparent)", "radial-gradient(50% 50% at 80% 80%,#ff79c6,transparent)", "#282a36"), glass: "40,42,54", alpha: .65, blur: 16, text: "#f8f8f2", muted: "rgba(248,248,242,.6)", accent: "#bd93f9", onAccent: "#282a36", font: "jetbrains", radius: 12 },
  { id: "mocha", name: "Catppuccin Mocha", cat: "Dark", wall: rg("radial-gradient(60% 60% at 30% 20%,#f5c2e7,transparent)", "radial-gradient(60% 60% at 80% 90%,#89b4fa,transparent)", "#1e1e2e"), glass: "30,30,46", alpha: .64, blur: 18, text: "#cdd6f4", muted: "rgba(205,214,244,.6)", accent: "#f5c2e7", onAccent: "#1e1e2e", font: "outfit", radius: 16 },
  { id: "rose-pine", name: "Rosé Pine", cat: "Dark", wall: rg("radial-gradient(60% 60% at 75% 25%,#ebbcba,transparent)", "radial-gradient(60% 60% at 20% 85%,#31748f,transparent)", "#191724"), glass: "25,23,36", alpha: .64, blur: 18, text: "#e0def4", muted: "rgba(224,222,244,.6)", accent: "#ebbcba", onAccent: "#191724", font: "fraunces", radius: 14 },
  { id: "gruvbox", name: "Gruvbox", cat: "Dark", wall: rg("radial-gradient(60% 60% at 30% 30%,#d79921,transparent)", "#282828"), glass: "40,40,40", alpha: .66, blur: 14, text: "#ebdbb2", muted: "rgba(235,219,178,.6)", accent: "#fabd2f", onAccent: "#282828", font: "plex", radius: 6 },
  // Light
  { id: "paper", name: "Paper", cat: "Light", light: true, wall: rg("radial-gradient(80% 60% at 50% 0%,#ffffff,transparent)", "#f1efe9"), glass: "255,255,255", alpha: .75, blur: 10, text: "#141414", muted: "rgba(20,20,20,.55)", accent: "#141414", onAccent: "#fff", font: "instrument", radius: 10, effects: ["grain"] },
  { id: "linen", name: "Linen", cat: "Light", light: true, wall: rg("linear-gradient(160deg,#f6f1e7,#e8e0cf)"), glass: "255,253,248", alpha: .7, blur: 14, text: "#2a2520", muted: "rgba(42,37,32,.55)", accent: "#8a6d3b", onAccent: "#fff", font: "fraunces", radius: 14, effects: ["grain"] },
  { id: "porcelain", name: "Porcelain", cat: "Light", light: true, wall: rg("radial-gradient(60% 60% at 80% 20%,#d7e6ff,transparent)", "#f7f9fc"), glass: "255,255,255", alpha: .7, blur: 22, text: "#0f172a", muted: "rgba(15,23,42,.55)", accent: "#1d4ed8", onAccent: "#fff", font: "outfit", radius: 20 },
  { id: "solar-light", name: "Solarized Light", cat: "Light", light: true, wall: rg("#fdf6e3"), glass: "238,232,213", alpha: .8, blur: 8, text: "#073642", muted: "rgba(7,54,66,.6)", accent: "#b58900", onAccent: "#fff", font: "plex", radius: 8 },
  { id: "mint-milk", name: "Mint Milk", cat: "Light", light: true, wall: rg("radial-gradient(60% 60% at 20% 80%,#b8f2d8,transparent)", "#f4fbf7"), glass: "255,255,255", alpha: .65, blur: 20, text: "#0b2b1f", muted: "rgba(11,43,31,.55)", accent: "#10b981", onAccent: "#fff", font: "outfit", radius: 22 },
  // Vivid
  { id: "aurora", name: "Aurora", cat: "Vivid", wall: rg("radial-gradient(40% 70% at 20% 30%,#00e6a7,transparent)", "radial-gradient(45% 70% at 60% 20%,#5b5bff,transparent)", "radial-gradient(40% 60% at 90% 70%,#ff4fd8,transparent)", "#050816"), glass: "5,8,22", alpha: .45, blur: 24, text: "#ffffff", muted: "rgba(255,255,255,.68)", accent: "#00e6a7", onAccent: "#04110c", font: "syne", radius: 18, effects: ["glow"] },
  { id: "sunset-drive", name: "Sunset Drive", cat: "Vivid", wall: rg("linear-gradient(180deg,#2b0a3d 0%,#b0185b 45%,#ff8a3d 72%,#ffd36e 100%)"), glass: "30,6,32", alpha: .45, blur: 20, text: "#fff2e8", muted: "rgba(255,242,232,.7)", accent: "#ffd36e", onAccent: "#2b0a3d", font: "outfit", radius: 18 },
  { id: "ocean", name: "Ocean Floor", cat: "Vivid", wall: rg("radial-gradient(60% 60% at 50% 0%,#18c8ff,transparent)", "linear-gradient(180deg,#023a5e,#001018)"), glass: "0,20,36", alpha: .45, blur: 22, text: "#e6fbff", muted: "rgba(230,251,255,.65)", accent: "#18c8ff", onAccent: "#001018", font: "geist", radius: 20 },
  { id: "sakura", name: "Sakura", cat: "Vivid", wall: rg("radial-gradient(50% 60% at 70% 30%,#ffb7d5,transparent)", "radial-gradient(60% 60% at 20% 90%,#ffe1ec,transparent)", "#3a1f2b"), glass: "58,31,43", alpha: .4, blur: 22, text: "#fff0f6", muted: "rgba(255,240,246,.7)", accent: "#ffb7d5", onAccent: "#3a1f2b", font: "fraunces", radius: 22 },
  { id: "lava", name: "Lava Lamp", cat: "Vivid", wall: rg("radial-gradient(35% 45% at 30% 70%,#ff3d00,transparent)", "radial-gradient(30% 40% at 70% 30%,#ff9100,transparent)", "#1a0500"), glass: "26,5,0", alpha: .5, blur: 22, text: "#fff1e6", muted: "rgba(255,241,230,.65)", accent: "#ff9100", onAccent: "#1a0500", font: "syne", radius: 26, effects: ["glow"] },
  { id: "toxic", name: "Toxic", cat: "Vivid", wall: rg("radial-gradient(50% 50% at 50% 50%,#7dff3d,transparent)", "#071300"), glass: "4,12,0", alpha: .6, blur: 16, text: "#d8ffc4", muted: "rgba(216,255,196,.6)", accent: "#7dff3d", onAccent: "#071300", font: "space", radius: 10, effects: ["glow"] },
  { id: "holo", name: "Holo Foil", cat: "Vivid", wall: rg("conic-gradient(from 0deg at 50% 50%,#ff9be8,#9be7ff,#fff7a8,#b0ffcf,#c9a8ff,#ff9be8)"), glass: "20,16,30", alpha: .42, blur: 28, text: "#ffffff", muted: "rgba(255,255,255,.72)", accent: "#ffffff", onAccent: "#111", font: "syne", radius: 24 },
  // Retro
  { id: "terminal", name: "Terminal Green", cat: "Retro", wall: rg("radial-gradient(70% 70% at 50% 50%,#032b0e,#000)"), glass: "0,10,2", alpha: .7, blur: 6, text: "#33ff66", muted: "rgba(51,255,102,.6)", accent: "#33ff66", onAccent: "#000", font: "vt323", radius: 2, effects: ["scanlines", "glow"] },
  { id: "amber-crt", name: "Amber CRT", cat: "Retro", wall: rg("radial-gradient(70% 70% at 50% 50%,#2b1a00,#000)"), glass: "10,6,0", alpha: .7, blur: 6, text: "#ffb000", muted: "rgba(255,176,0,.6)", accent: "#ffb000", onAccent: "#000", font: "vt323", radius: 2, effects: ["scanlines", "glow", "vignette"] },
  { id: "synthwave", name: "Synthwave", cat: "Retro", wall: rg("linear-gradient(180deg,#120024 0%,#2d0b5a 50%,#ff2a6d 50.3%,#120024 51%)", "repeating-linear-gradient(90deg,rgba(255,42,109,.35) 0 1px,transparent 1px 40px)"), glass: "18,0,36", alpha: .55, blur: 14, text: "#f9e6ff", muted: "rgba(249,230,255,.65)", accent: "#ff2a6d", onAccent: "#fff", font: "orbitron", radius: 6, effects: ["glow", "grid"] },
  { id: "vaporwave", name: "Vaporwave", cat: "Retro", wall: rg("linear-gradient(180deg,#ff71ce,#01cdfe 60%,#b967ff)"), glass: "40,10,60", alpha: .4, blur: 18, text: "#ffffff", muted: "rgba(255,255,255,.75)", accent: "#fffb96", onAccent: "#2a0a3c", font: "space", radius: 4 },
  { id: "eight-bit", name: "8-Bit", cat: "Retro", wall: rg("repeating-conic-gradient(#1b1b3a 0 25%,#232350 0 50%) 0 0/24px 24px"), glass: "16,16,40", alpha: .8, blur: 0, text: "#ffffff", muted: "rgba(255,255,255,.6)", accent: "#ffd400", onAccent: "#000", font: "press", radius: 0 },
  { id: "classic-gray", name: "Classic Gray", cat: "Retro", light: true, wall: rg("#008080"), glass: "192,192,192", alpha: 1, blur: 0, text: "#000000", muted: "rgba(0,0,0,.6)", accent: "#000080", onAccent: "#fff", font: "plex", radius: 0 },
  // Editorial
  { id: "newsprint", name: "Newsprint", cat: "Editorial", light: true, wall: rg("#eae6dc"), glass: "245,242,234", alpha: .92, blur: 0, text: "#111111", muted: "rgba(17,17,17,.6)", accent: "#c8102e", onAccent: "#fff", font: "playfair", radius: 0, effects: ["grain"] },
  { id: "blueprint", name: "Blueprint", cat: "Editorial", wall: rg("linear-gradient(rgba(255,255,255,.08) 1px,transparent 1px) 0 0/24px 24px", "linear-gradient(90deg,rgba(255,255,255,.08) 1px,transparent 1px) 0 0/24px 24px", "#0b3d91"), glass: "11,61,145", alpha: .55, blur: 6, text: "#eaf2ff", muted: "rgba(234,242,255,.65)", accent: "#ffffff", onAccent: "#0b3d91", font: "plex", radius: 2 },
  { id: "swiss", name: "Swiss", cat: "Editorial", light: true, wall: rg("linear-gradient(90deg,#ff2d20 0 22%,#f4f4f4 22%)"), glass: "255,255,255", alpha: .9, blur: 0, text: "#000", muted: "rgba(0,0,0,.55)", accent: "#ff2d20", onAccent: "#fff", font: "space", radius: 0 },
  { id: "bauhaus", name: "Bauhaus", cat: "Editorial", light: true, wall: rg("radial-gradient(circle at 80% 25%,#f2c12e 0 14%,transparent 14.2%)", "linear-gradient(135deg,transparent 60%,#1d4e89 60%)", "#efe7d6"), glass: "255,250,240", alpha: .82, blur: 4, text: "#111", muted: "rgba(17,17,17,.6)", accent: "#d7263d", onAccent: "#fff", font: "syne", radius: 0 },
  { id: "ink", name: "Ink & Brush", cat: "Editorial", light: true, wall: rg("radial-gradient(40% 30% at 70% 70%,rgba(0,0,0,.18),transparent)", "#f4f0e6"), glass: "255,255,255", alpha: .7, blur: 8, text: "#1a1a1a", muted: "rgba(26,26,26,.55)", accent: "#b2221e", onAccent: "#fff", font: "caveat", radius: 12, effects: ["grain"] },
]

export const themeById = (id: string) => THEMES.find((t) => t.id === id) ?? THEMES[0]
