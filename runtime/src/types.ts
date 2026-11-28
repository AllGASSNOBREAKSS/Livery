export type Role =
  | "app-bg" | "sidebar" | "task-panel" | "composer" | "search" | "header" | "card"
  | "bubble-user" | "bubble-ai" | "modal" | "menu" | "upsell" | "disclaimer" | "model-picker" | "chat-column"

export const ROLES: Role[] = ["app-bg", "sidebar", "task-panel", "composer", "search", "header", "card", "bubble-user", "bubble-ai", "modal", "menu", "upsell", "disclaimer", "model-picker", "chat-column"]

export type RGB = [number, number, number]

export type Wall = { kind: "theme" | "image" | "video"; key?: string; mime?: string; rgb: RGB }

export type PanelTheme = { id: string }

export type PanelApp = { id: string; name: string; status: string; surfaces: number; enabled: boolean }
export type PanelBg = { id: string; label: string; thumb?: string; badge?: string; group: "we" | "upload" | "builtin" }

/** Everything the corner panel shows. Kept small; thumbnails stream in as blobs on demand. */
export type PanelState = {
  appId: string
  appName: string
  themeId: string
  glass: number
  blur: number
  dim: number
  wallpaper: string
  smart: boolean
  tweaks: Record<string, unknown>
  apps: PanelApp[]
  backgrounds: PanelBg[]
  weImported: number
  version: string
}

export type Payload = {
  enabled: boolean
  platformId: string
  css: string
  cssHash: string
  hints: Partial<Record<Role, string[]>>
  smart: boolean
  rolesVersion: number
  wall: Wall
  dim: number
  effects: { grain: boolean; scanlines: boolean; vignette: boolean; glow: boolean }
  motion: boolean
  fullMotion?: boolean
  pauseHidden: boolean
  blur: number
  textRgb: RGB
  fonts: { family: string; key: string }[]
  orb: boolean
  panel: PanelState | null
}
