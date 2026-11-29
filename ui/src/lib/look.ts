import type { CSSProperties } from "react"
import type { Surface, Theme } from "@/themes"
import type { AppState } from "@/store"

export const KIND_LABEL: Record<Theme["kind"], string> = { glass: "Glass", static: "Solid", retro: "Retro", gaming: "Gaming", anime: "Anime", comic: "Comic" }

/** Text colour the theme prefers on its own art. */
export function inkFor(t: Theme) {
  if (t.prefer === "light") return t.light
  if (t.prefer === "dark") return t.dark
  return t.wallLuma > 140 ? t.dark : t.light
}

/** CSS for a theme surface (nav or composer). "auto" tint falls back to a neutral grey in previews. */
export function surfaceStyle(s: Surface): CSSProperties {
  const tint = s.tint === "auto" ? "40,40,48" : s.tint
  const blur = s.style === "glass" && s.blur ? `blur(${Math.min(s.blur, 16)}px)` : undefined
  return { background: `rgba(${tint},${s.alpha})`, backdropFilter: blur, WebkitBackdropFilter: blur, border: s.border === "none" ? undefined : s.border, boxShadow: s.shadow === "none" ? undefined : s.shadow }
}

/** Plain-language status for an app. */
export function statusText(a: AppState) {
  switch (a.status) {
    case "styled": return "Themed"
    case "scanning": return "Connecting…"
    case "paused": return "Off"
    case "needs-relaunch": return "Needs a restart"
    case "native-only": return "Can't be themed"
    case "not-installed": return "Not installed"
    case "installed": return "Not open"
    case "running": return "Open"
    default: return "Not open"
  }
}
