import type { CSSProperties } from "react"
import type { MarkId } from "@/components/marks"

/**
 * Livery's own look: Swatchbook, the only one. Users can't change it; Studio sends `settings.look = "swatch"`
 * to the engine so the corner panel matches. Only Livery's UI uses these fonts and colours; a themed app's
 * fonts are never touched.
 */
export type LookId = "swatch"

export type LookTokens = {
  canvas: string; surface: string; raised: string; line: string; text: string; muted: string
  accent: string; onAccent: string; ok: string; warn: string
}

/** The corner panel's skin (the runtime panel reads `settings.look`). */
export type PanelSkin = {
  font: string; glass: string; solid: string; edge: string; shadow: string; text: string; muted: string; line: string
  accent: string; onAccent: string; onText: string; radius: number; rowRadius: number; mark: MarkId; ink: string
}

export type Look = {
  id: LookId; name: string
  /** body text */
  font: string; mono: string
  /** the app name "Livery": the same font as the text, in bold */
  brand: string
  display: CSSProperties
  tok: LookTokens; mark: MarkId; skin: PanelSkin; dark: boolean
}

/** Text font. Coolvetica comes from ui/public/fonts (see the README there); until it is dropped in, Instrument Sans. */
const TEXT_FONT = '"Coolvetica", "Instrument Sans Variable", "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif'

export const LOOK: Look = {
  id: "swatch", name: "Swatchbook", dark: false,
  font: TEXT_FONT, brand: TEXT_FONT, mono: '"IBM Plex Mono", ui-monospace, monospace',
  display: { fontWeight: 600, letterSpacing: "-0.01em" },
  mark: "stripe",
  tok: { canvas: "#D9DBDF", surface: "#F1F2F3", raised: "#FFFFFF", line: "#D2D5D9", text: "#121316", muted: "#5D6168", accent: "#F2C200", onAccent: "#121316", ok: "#1F9D55", warn: "#C2410C" },
  skin: { font: '"Instrument Sans Variable", system-ui', glass: "rgba(255,255,255,.76)", solid: "#dcdfeb", edge: "inset 0 1px 0 rgba(255,255,255,.95), inset 0 0 0 1px rgba(18,19,22,.06)", shadow: "0 20px 50px rgba(10,12,20,.28), 0 2px 8px rgba(10,12,20,.16)", text: "#121316", muted: "rgba(18,19,22,.58)", line: "rgba(18,19,22,.07)", accent: "#F2C200", onAccent: "#121316", onText: "#FFFFFF", radius: 22, rowRadius: 9, mark: "stripe", ink: "#121316" },
}

/** Dark Swatchbook: graphite surfaces, light text, the same accent. Mirrors html[data-theme="dark"] in index.css. */
export const DARK_TOK: LookTokens = { canvas: "#141518", surface: "#1E1F23", raised: "#27292E", line: "#33363C", text: "#ECEDEF", muted: "#9A9FA7", accent: "#F2C200", onAccent: "#121316", ok: "#3DBE78", warn: "#F08A4B" }

/** Dark mode is kept in localStorage (`livery:dark`, "true"/"false") so public/theme-boot.js can apply it before first paint. */
export const DARK_KEY = "livery:dark"
export function readDark(): boolean | null {
  try { const v = localStorage.getItem(DARK_KEY); return v === "true" ? true : v === "false" ? false : null } catch { return null }
}
export function saveDark(on: boolean) {
  try { localStorage.setItem(DARK_KEY, on ? "true" : "false") } catch { /* storage blocked: the engine copy still holds it */ }
}

/** Writes the look's tokens and fonts onto <html> so Tailwind and shadcn components pick them up. */
export function applyLookToDocument(dark = readDark() === true) {
  const l = LOOK, t = dark ? DARK_TOK : l.tok, root = document.documentElement
  root.dataset.look = l.id
  root.dataset.theme = dark ? "dark" : "light"
  root.classList.toggle("dark", dark)
  root.style.colorScheme = dark ? "dark" : "light"
  root.style.removeProperty("background")
  const vars: Record<string, string> = {
    "--lv-canvas": t.canvas, "--lv-surface": t.surface, "--lv-raised": t.raised, "--lv-line": t.line,
    "--lv-text": t.text, "--lv-muted": t.muted, "--lv-accent": t.accent, "--lv-on-accent": t.onAccent,
    "--lv-ok": t.ok, "--lv-warn": t.warn, "--lv-font": l.font, "--lv-mono": l.mono,
    "--lv-warn-bg": dark ? "#2E2219" : "#FFF3E8", "--lv-warn-line": dark ? "#5A3A22" : "#F7C8A3",
    "--lv-radius": "14px", "--lv-focus": t.text,
  }
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v)
}
