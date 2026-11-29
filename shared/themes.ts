/**
 * The seven Livery themes. Shared by Studio, the in-app runtime and the engine.
 *
 * A theme never changes fonts. It describes:
 *  - its own background art (used when the wallpaper backdrop is off),
 *  - the navigation panel (glass with blur and tint, or a solid static colour),
 *  - the composer / search style, the accent, the line colour,
 *  - the light and dark text colours (the runtime picks per region for 4.5:1 contrast).
 */
export type ThemeKind = "glass" | "static" | "retro" | "gaming" | "anime" | "comic"

export type Surface = {
  /** "glass" blurs what is behind it; "solid" is a static colour, never blurred */
  style: "glass" | "solid"
  /** "r,g,b" or "auto" (sampled from the wallpaper's dominant colour) */
  tint: string
  alpha: number
  blur: number
  /** CSS border for the surface edge */
  border: string
  /** CSS box-shadow for the surface */
  shadow: string
}

export type Theme = {
  id: string
  name: string
  kind: ThemeKind
  desc: string
  /** CSS background for the theme's own art */
  wall: string
  /** average luma (0..255, sRGB) of the art, used for contrast when there is no wallpaper */
  wallLuma: number
  nav: Surface
  composer: Surface & { radius: number }
  /** solid glass for menus, popovers, tooltips, dialogs */
  menu: string
  accent: string
  onAccent: string
  /** subtle line colour for borders and dividers */
  line: string
  /** text colours; `prefer` wins whenever it reaches 4.5:1 */
  light: string
  dark: string
  prefer: "light" | "dark" | "auto"
  /** default wallpaper look */
  opacity: number
  blur: number
  dim: number
  /** effects, all static */
  scanlines?: boolean
  glow?: boolean
  /** extra outline used on cards and selected rows (Comic Pop) */
  card?: string
}

const rg = (...s: string[]) => s.join(",")

export const THEMES: Theme[] = [
  {
    id: "smoke", name: "Smoke", kind: "glass", desc: "Grey smoked glass, white text",
    wall: rg("radial-gradient(70% 60% at 50% 0%,#5e5e5e,transparent)", "radial-gradient(60% 50% at 80% 100%,#2b2b2b,transparent)", "#141414"),
    wallLuma: 42,
    nav: { style: "glass", tint: "28,28,30", alpha: .46, blur: 24, border: "none", shadow: "inset -1px 0 0 rgba(255,255,255,.08)" },
    composer: { style: "glass", tint: "36,36,38", alpha: .5, blur: 20, border: "1px solid rgba(255,255,255,.14)", shadow: "0 10px 30px rgba(0,0,0,.28)", radius: 18 },
    menu: "rgba(30,30,32,.96)", accent: "#e6e6e6", onAccent: "#111111", line: "rgba(255,255,255,.12)",
    light: "#f4f4f5", dark: "#111113", prefer: "light", opacity: 100, blur: 0, dim: 18,
  },
  {
    id: "chrome", name: "Liquid Chrome", kind: "glass", desc: "Polished silver gradients with a bright specular composer edge",
    wall: rg("conic-gradient(from 210deg at 60% 40%,#d9d9de,#5d5d63,#f2f2f4,#34343a,#c4c4ca,#d9d9de)"),
    wallLuma: 150,
    nav: { style: "glass", tint: "22,22,26", alpha: .42, blur: 26, border: "none", shadow: "inset -1px 0 0 rgba(255,255,255,.22)" },
    composer: { style: "glass", tint: "30,30,36", alpha: .44, blur: 22, border: "1px solid rgba(255,255,255,.42)", shadow: "inset 0 1px 0 rgba(255,255,255,.75), inset 0 -1px 0 rgba(255,255,255,.14), 0 12px 32px rgba(0,0,0,.35)", radius: 22 },
    menu: "rgba(28,28,33,.96)", accent: "#ffffff", onAccent: "#000000", line: "rgba(255,255,255,.16)",
    light: "#ffffff", dark: "#0c0c10", prefer: "light", opacity: 100, blur: 0, dim: 22, glow: true,
  },
  {
    id: "terminal", name: "Terminal Green", kind: "retro", desc: "Black with phosphor green accents and faint scanlines",
    wall: rg("radial-gradient(70% 70% at 50% 50%,#04230c,#000)"),
    wallLuma: 10,
    nav: { style: "solid", tint: "1,10,3", alpha: .94, blur: 0, border: "none", shadow: "inset -1px 0 0 rgba(51,255,102,.28)" },
    composer: { style: "solid", tint: "2,22,8", alpha: .8, blur: 0, border: "1px solid rgba(51,255,102,.6)", shadow: "0 0 0 1px rgba(51,255,102,.14)", radius: 4 },
    menu: "rgba(0,12,3,.97)", accent: "#33ff66", onAccent: "#000000", line: "rgba(51,255,102,.2)",
    light: "#d4ffde", dark: "#021a08", prefer: "light", opacity: 100, blur: 0, dim: 35, scanlines: true,
  },
  {
    id: "blueprint", name: "Blueprint", kind: "static", desc: "Deep blue with a fine white grid",
    wall: rg("linear-gradient(rgba(255,255,255,.09) 1px,transparent 1px) 0 0/24px 24px", "linear-gradient(90deg,rgba(255,255,255,.09) 1px,transparent 1px) 0 0/24px 24px", "#0b3d91"),
    wallLuma: 62,
    nav: { style: "solid", tint: "7,44,108", alpha: .95, blur: 0, border: "none", shadow: "inset -1px 0 0 rgba(255,255,255,.35)" },
    composer: { style: "solid", tint: "9,50,122", alpha: .92, blur: 0, border: "1px solid rgba(255,255,255,.6)", shadow: "none", radius: 3 },
    menu: "rgba(8,44,106,.97)", accent: "#ffffff", onAccent: "#0b3d91", line: "rgba(255,255,255,.22)",
    light: "#eef4ff", dark: "#04163a", prefer: "light", opacity: 100, blur: 0, dim: 30,
  },
  {
    id: "anime", name: "Anime Glass", kind: "anime", desc: "Made for illustrated wallpapers: a tinted, blurred nav and a clear chat area",
    wall: rg("radial-gradient(55% 60% at 75% 25%,#f3b8d9,transparent)", "radial-gradient(60% 60% at 20% 80%,#7c9cff,transparent)", "#2a2340"),
    wallLuma: 96,
    nav: { style: "glass", tint: "auto", alpha: .4, blur: 30, border: "none", shadow: "inset -1px 0 0 rgba(255,255,255,.12)" },
    composer: { style: "glass", tint: "auto", alpha: .44, blur: 24, border: "1px solid rgba(255,255,255,.22)", shadow: "0 12px 34px rgba(0,0,0,.25)", radius: 18 },
    menu: "rgba(24,22,36,.95)", accent: "#9db8ff", onAccent: "#0b1030", line: "rgba(255,255,255,.14)",
    light: "#ffffff", dark: "#10101a", prefer: "auto", opacity: 100, blur: 0, dim: 0,
  },
  {
    id: "neon", name: "Neon Arcade", kind: "gaming", desc: "Near-black with magenta and cyan, a glowing composer outline",
    wall: rg("radial-gradient(45% 55% at 15% 85%,rgba(255,43,214,.35),transparent)", "radial-gradient(45% 55% at 85% 15%,rgba(0,240,255,.28),transparent)", "#07040d"),
    wallLuma: 18,
    nav: { style: "solid", tint: "10,6,20", alpha: .95, blur: 0, border: "none", shadow: "inset -1px 0 0 rgba(255,43,214,.55)" },
    composer: { style: "solid", tint: "20,12,38", alpha: .82, blur: 0, border: "1px solid #00f0ff", shadow: "0 0 0 1px rgba(255,43,214,.45), 0 0 18px rgba(0,240,255,.45), 0 0 36px rgba(255,43,214,.28)", radius: 14 },
    menu: "rgba(12,8,24,.97)", accent: "#ff2bd6", onAccent: "#ffffff", line: "rgba(0,240,255,.22)",
    light: "#f4ecff", dark: "#0a0612", prefer: "light", opacity: 100, blur: 0, dim: 30, glow: true,
  },
  {
    id: "comic", name: "Comic Pop", kind: "comic", desc: "Off-white halftone, thick black outlines, bold yellow and red",
    wall: rg("radial-gradient(rgba(0,0,0,.14) 1.3px,transparent 1.8px) 0 0/11px 11px", "linear-gradient(160deg,#fff8e1,#fbefd0)"),
    wallLuma: 238,
    nav: { style: "solid", tint: "255,214,10", alpha: .96, blur: 0, border: "none", shadow: "inset -3px 0 0 #111111" },
    composer: { style: "solid", tint: "255,249,230", alpha: .9, blur: 0, border: "3px solid #111111", shadow: "5px 5px 0 #111111", radius: 14 },
    menu: "rgba(255,253,242,.98)", accent: "#e63946", onAccent: "#ffffff", line: "rgba(17,17,17,.55)",
    light: "#ffffff", dark: "#111111", prefer: "dark", opacity: 100, blur: 0, dim: 0, card: "2px solid #111111",
  },
]

export const THEME_IDS = THEMES.map((t) => t.id)

export const themeById = (id: string) => THEMES.find((t) => t.id === id) ?? THEMES[0]
