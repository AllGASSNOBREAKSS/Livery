import type { Payload } from "../types"

/** Corner orb + panel. Filled in by the Preact panel (M6). */
let enabled = false

export function mountPanel(p: Payload) {
  enabled = p.orb
}

export function unmountPanel() {
  enabled = false
}

export function togglePanel(): boolean {
  return enabled
}
