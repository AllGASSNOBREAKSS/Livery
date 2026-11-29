import { mediaUrl } from "@/lib/engine"
import { BUILTIN } from "@/wallart"
import type { Background } from "@/store"

/** Local stand-in art for built-in backgrounds, used if the engine has no thumbnail. */
function fallbackFor(id: string) {
  const [group, key] = [id.slice(0, id.indexOf(":")), id.slice(id.indexOf(":") + 1)]
  return group === "builtin" ? BUILTIN.find((b) => b.id === key)?.src || "" : ""
}

/** Thumbnail URL for a background, and the local stand-in to use if the engine has none. */
export function thumbSources(bg: Pick<Background, "id" | "thumb">) {
  return { src: bg.thumb ? mediaUrl(bg.thumb) : fallbackFor(bg.id), fallback: fallbackFor(bg.id) }
}
