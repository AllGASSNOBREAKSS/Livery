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
  /** the app name "Livery" only */
  brand: string
  display: CSSProperties
  tok: LookTokens; mark: MarkId; skin: PanelSkin; dark: boolean
}

/** Text font. Coolvetica comes from ui/public/fonts (see the README there); until it is dropped in, Instrument Sans. */
const TEXT_FONT = '"Coolvetica", "Instrument Sans Variable", "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif'
/** The name "Livery". Shadow of the Deads from ui/public/fonts, else a condensed display face. */
const BRAND_FONT = '"Shadow of the Deads", "Bebas Neue", Impact, "Arial Narrow Bold", "Segoe UI Black", sans-serif'

export const LOOK: Look = {
  id: "swatch", name: "Swatchbook", dark: false,
  font: TEXT_FONT, brand: BRAND_FONT, mono: '"IBM Plex Mono", ui-monospace, monospace',
  display: { fontWeight: 600, letterSpacing: "-0.01em" },
  mark: "stripe",
  tok: { canvas: "#D9DBDF", surface: "#F1F2F3", raised: "#FFFFFF", line: "#D2D5D9", text: "#121316", muted: "#5D6168", accent: "#F2C200", onAccent: "#121316", ok: "#1F9D55", warn: "#C2410C" },
  skin: { font: '"Instrument Sans Variable", system-ui', glass: "rgba(255,255,255,.76)", solid: "#dcdfeb", edge: "inset 0 1px 0 rgba(255,255,255,.95), inset 0 0 0 1px rgba(18,19,22,.06)", shadow: "0 20px 50px rgba(10,12,20,.28), 0 2px 8px rgba(10,12,20,.16)", text: "#121316", muted: "rgba(18,19,22,.58)", line: "rgba(18,19,22,.07)", accent: "#F2C200", onAccent: "#121316", onText: "#FFFFFF", radius: 22, rowRadius: 9, mark: "stripe", ink: "#121316" },
}

/** Writes the look's tokens and fonts onto <html> so Tailwind and shadcn components pick them up. */
export function applyLookToDocument() {
  const l = LOOK, t = l.tok, root = document.documentElement
  root.dataset.look = l.id
  root.style.colorScheme = "light"
  const vars: Record<string, string> = {
    "--lv-canvas": t.canvas, "--lv-surface": t.surface, "--lv-raised": t.raised, "--lv-line": t.line,
    "--lv-text": t.text, "--lv-muted": t.muted, "--lv-accent": t.accent, "--lv-on-accent": t.onAccent,
    "--lv-ok": t.ok, "--lv-warn": t.warn, "--lv-font": l.font, "--lv-brand": l.brand, "--lv-mono": l.mono,
    "--lv-radius": "14px", "--lv-focus": t.text,
  }
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v)
}
