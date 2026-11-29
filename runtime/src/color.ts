import type { RGB } from "./types"

/** Colour helpers. All parsing goes through a tiny cache; unknown formats are rasterised once. */
export type RGBA = [number, number, number, number]

const lin = (v: number) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 }
export const lum = (c: RGB | RGBA) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2])
export const contrast = (a: RGB | RGBA, b: RGB | RGBA) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }
export const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
export const css = (c: RGB, a = 1) => a >= 1 ? `rgb(${c.map(Math.round).join(",")})` : `rgba(${c.map(Math.round).join(",")},${Math.round(a * 1000) / 1000})`

const cache = new Map<string, RGBA | null>()
let ctx: CanvasRenderingContext2D | null = null

/** Parses any CSS colour (rgb, hex, hsl, oklch, color-mix…) to sRGB RGBA, or null. */
export function parse(v: string): RGBA | null {
  if (!v) return null
  const hit = cache.get(v)
  if (hit !== undefined) return hit
  let out: RGBA | null = null
  const m = /^rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/.exec(v)
  if (m) {
    const a = m[4] === undefined ? 1 : m[4].endsWith("%") ? parseFloat(m[4]) / 100 : Number(m[4])
    out = [Number(m[1]), Number(m[2]), Number(m[3]), a]
  } else if (v === "transparent") out = [0, 0, 0, 0]
  else {
    try {
      if (CSS.supports("color", v)) {
        ctx ||= document.createElement("canvas").getContext("2d", { willReadFrequently: true })
        if (ctx) {
          ctx.canvas.width = ctx.canvas.height = 1
          ctx.clearRect(0, 0, 1, 1)
          ctx.fillStyle = v
          ctx.fillRect(0, 0, 1, 1)
          const d = ctx.getImageData(0, 0, 1, 1).data
          out = d[3] ? [Math.round(d[0] * 255 / d[3]), Math.round(d[1] * 255 / d[3]), Math.round(d[2] * 255 / d[3]), d[3] / 255] : [0, 0, 0, 0]
        }
      }
    } catch { out = null }
  }
  if (cache.size > 4000) cache.clear()
  cache.set(v, out)
  return out
}

export function toHslChannels([r, g, b]: RGB) {
  const R = r / 255, G = g / 255, B = b / 255
  const max = Math.max(R, G, B), min = Math.min(R, G, B), l = (max + min) / 2
  let h = 0, s = 0
  if (max !== min) {
    const d = max - min
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
    h = max === R ? (G - B) / d + (G < B ? 6 : 0) : max === G ? (B - R) / d + 2 : (R - G) / d + 4
    h *= 60
  }
  return `${Math.round(h * 10) / 10} ${Math.round(s * 1000) / 10}% ${Math.round(l * 1000) / 10}%`
}

export function fromHslChannels(v: string): RGB | null {
  const m = /^(-?[\d.]+)(?:deg)?\s+([\d.]+)%\s+([\d.]+)%/.exec(v.trim())
  if (!m) return null
  const h = (Number(m[1]) % 360 + 360) % 360 / 360, s = Number(m[2]) / 100, l = Number(m[3]) / 100
  if (!s) return [l * 255, l * 255, l * 255]
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q
  const f = (t: number) => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 0.5 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p }
  return [f(h + 1 / 3) * 255, f(h) * 255, f(h - 1 / 3) * 255]
}
