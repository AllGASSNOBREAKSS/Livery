export type RGB = [number, number, number]

export type Region = "nav" | "content" | "header" | "composer" | "search"
export const REGIONS: Region[] = ["nav", "content", "header", "composer", "search"]

export type Surface = { glass: boolean; rgb: RGB; alpha: number; blur: number }

/** The theme as numbers (the static CSS comes compiled from the engine). */
export type RuntimeTheme = {
  id: string
  kind: string
  wallLuma: number
  nav: Surface
  composer: Surface
  menu: RGB
  menuAlpha: number
  accent: RGB
  line: RGB
  lineAlpha: number
  light: RGB
  dark: RGB
  prefer: "light" | "dark" | "auto"
  scanlines: boolean
}

export type Wall = {
  kind: "theme" | "image" | "video"
  key?: string
  mime?: string
  rgb: RGB
  /** 32×18 sRGB luma grid of the wallpaper (base64), for per-region contrast */
  grid?: string
  /** width / height of the wallpaper media */
  aspect?: number
  /** thumbnail blob key, shown at once while the full file loads */
  thumb?: string
  /** a video still being prepared: this is its poster */
  preparing?: boolean
}

export type Look = { opacity: number; blur: number; dim: number; backdrop: boolean }

/** The wallpaper part of the payload; switching wallpapers sends only this. */
export type WallPart = { wall: Wall; look: Look; motion: boolean; pauseHidden: boolean }

export type PanelBg = { id: string; label: string; thumb?: string; badge?: string; group: "we" | "upload" | "builtin"; still?: boolean }

/** Everything the corner panel shows. */
export type PanelState = {
  appId: string
  appName: string
  themeId: string
  backdrop: boolean
  wallpaper: string
  opacity: number
  blur: number
  dim: number
  backgrounds: PanelBg[]
  version: string
  /** Studio App look: paddock | cockpit | swatch (the panel follows its skin) */
  look?: string
  /** "Needs you": one inline notice with one action (a message type sent to the engine) */
  attention?: { text: string; label: string; action: string } | null
}

export type Adapter = { regions: Partial<Record<Region, string[]>>; preserve: string[]; noGeometry?: Region[] }

export type Payload = {
  enabled: boolean
  platformId: string
  css: string
  cssHash: string
  adapter: Adapter
  theme: RuntimeTheme
  wall: WallPart
  orb: boolean
  panel: PanelState | null
}
