import type { CSSProperties } from "react"
import type { MarkId } from "@/components/marks"

/**
 * Livery's own app looks (Settings → Appearance → App look). Ported from the approved previews
 * (`src/previews/directions.tsx`, `DIRS`). Only Livery's UI uses these fonts and colours; a themed
 * app's fonts are never touched.
 */
export type LookId = "paddock" | "cockpit" | "swatch"

export type LookTokens = {
  canvas: string; surface: string; raised: string; line: string; text: string; muted: string
  accent: string; onAccent: string; ok: string; warn: string
}

/** The corner panel's skin for this look (the runtime panel reads `settings.look`). */
export type PanelSkin = {
  font: string; glass: string; solid: string; edge: string; shadow: string; text: string; muted: string; line: string
  accent: string; onAccent: string; onText: string; radius: number; rowRadius: number; mark: MarkId; ink: string
}

export type Look = {
  id: LookId; name: string; blurb: string
  font: string; mono: string; display: CSSProperties
  tok: LookTokens; mark: MarkId; skin: PanelSkin; dark: boolean
}

const PLEX_MONO = '"IBM Plex Mono", ui-monospace, monospace'

export const LOOKS: Record<LookId, Look> = {
  paddock: {
    id: "paddock", name: "Paddock", blurb: "Dark and dense, with condensed titles.", dark: true,
    font: '"Archivo Variable", system-ui, sans-serif', mono: PLEX_MONO,
    display: { fontStretch: "72%", fontWeight: 800, letterSpacing: "-0.01em" },
    mark: "disc",
    tok: { canvas: "#16171B", surface: "#1D1F24", raised: "#24262C", line: "#2E3138", text: "#EFEFEC", muted: "#8E929A", accent: "#F5C400", onAccent: "#16171B", ok: "#46D38A", warn: "#FF8A3D" },
    skin: { font: '"Archivo Variable", system-ui', glass: "rgba(28,29,34,.74)", solid: "#262a3c", edge: "inset 0 1px 0 rgba(255,255,255,.12), inset 0 0 0 1px rgba(255,255,255,.07)", shadow: "0 18px 50px rgba(0,0,0,.38), 0 2px 8px rgba(0,0,0,.25)", text: "#F2F2EF", muted: "rgba(242,242,239,.6)", line: "rgba(255,255,255,.08)", accent: "#F5C400", onAccent: "#16171B", onText: "#16171B", radius: 20, rowRadius: 7, mark: "disc", ink: "#F2F2EF" },
  },
  cockpit: {
    id: "cockpit", name: "Cockpit", blurb: "Instrument panel with live readouts.", dark: true,
    font: '"IBM Plex Sans", system-ui, sans-serif', mono: PLEX_MONO,
    display: { fontWeight: 600, letterSpacing: "-0.015em" },
    mark: "bezel",
    tok: { canvas: "#181A17", surface: "#20231F", raised: "#282C26", line: "#353A31", text: "#E6E9E0", muted: "#8D9486", accent: "#FFB800", onAccent: "#181A17", ok: "#8BD17C", warn: "#FF8A3D" },
    skin: { font: '"IBM Plex Sans", system-ui', glass: "rgba(30,33,28,.76)", solid: "#272b38", edge: "inset 0 1px 0 rgba(255,255,255,.1), inset 0 0 0 1px rgba(255,255,255,.06)", shadow: "0 16px 44px rgba(0,0,0,.4), 0 2px 6px rgba(0,0,0,.3)", text: "#E9ECE3", muted: "rgba(233,236,227,.58)", line: "rgba(255,255,255,.07)", accent: "#FFB800", onAccent: "#181A17", onText: "#181A17", radius: 14, rowRadius: 4, mark: "bezel", ink: "#E9ECE3" },
  },
  swatch: {
    id: "swatch", name: "Swatchbook", blurb: "Light and calm, themes as paint chips.", dark: false,
    font: '"Instrument Sans Variable", system-ui, sans-serif', mono: PLEX_MONO,
    display: { fontWeight: 600, letterSpacing: "-0.025em" },
    mark: "stripe",
    tok: { canvas: "#D9DBDF", surface: "#F1F2F3", raised: "#FFFFFF", line: "#D2D5D9", text: "#121316", muted: "#5D6168", accent: "#F2C200", onAccent: "#121316", ok: "#1F9D55", warn: "#C2410C" },
    skin: { font: '"Instrument Sans Variable", system-ui', glass: "rgba(255,255,255,.76)", solid: "#dcdfeb", edge: "inset 0 1px 0 rgba(255,255,255,.95), inset 0 0 0 1px rgba(18,19,22,.06)", shadow: "0 20px 50px rgba(10,12,20,.28), 0 2px 8px rgba(10,12,20,.16)", text: "#121316", muted: "rgba(18,19,22,.58)", line: "rgba(18,19,22,.07)", accent: "#F2C200", onAccent: "#121316", onText: "#FFFFFF", radius: 22, rowRadius: 9, mark: "stripe", ink: "#121316" },
  },
}

export const LOOK_IDS = Object.keys(LOOKS) as LookId[]
export const DEFAULT_LOOK: LookId = "paddock"
export const LOOK_KEY = "livery:look"

export const isLook = (v: unknown): v is LookId => typeof v === "string" && v in LOOKS

/** The look saved in this Studio, or null when there is none (or storage is blocked). */
export function readSavedLook(): LookId | null {
  try { const v = localStorage.getItem(LOOK_KEY); return isLook(v) ? v : null } catch { return null }
}

export function saveLook(id: LookId) {
  try { localStorage.setItem(LOOK_KEY, id) } catch { /* storage blocked: the engine copy still holds it */ }
}

/** Writes the look's tokens and fonts onto <html> so Tailwind and shadcn components pick them up. */
export function applyLookToDocument(id: LookId) {
  const l = LOOKS[id], t = l.tok, root = document.documentElement
  root.dataset.look = id
  root.style.colorScheme = l.dark ? "dark" : "light"
  const vars: Record<string, string> = {
    "--lv-canvas": t.canvas, "--lv-surface": t.surface, "--lv-raised": t.raised, "--lv-line": t.line,
    "--lv-text": t.text, "--lv-muted": t.muted, "--lv-accent": t.accent, "--lv-on-accent": t.onAccent,
    "--lv-ok": t.ok, "--lv-warn": t.warn, "--lv-font": l.font, "--lv-mono": l.mono,
    "--lv-radius": id === "swatch" ? "14px" : "8px",
    // Keyboard focus ring: yellow reads on the dark looks, ink on the light one.
    "--lv-focus": l.dark ? t.accent : t.text,
  }
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v)
}
