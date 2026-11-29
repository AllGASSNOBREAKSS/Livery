/** The Livery panel's state in Claude: whether it is open, the wallpaper page, and the look it last drew. */
export type Livery = { isOpen: boolean; page: number; rev: string }

declare module 'claude-code' {
  interface PluginState {
    'livery-claude': {
      isOpen: boolean
      page: number
      rev: string
    }
  }
}
