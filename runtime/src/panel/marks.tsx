/**
 * Livery marks (ported from the approved previews). Every dither cell is kept only if its whole
 * square lies inside the shape, so nothing pokes outside the ring. Under 24 px the simpler tray
 * drawing is used.
 */
export type MarkId = "disc" | "bezel" | "stripe"

const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]
type Cell = { x: number; y: number; s: number; hot: boolean }

function cells(n: number, inside: (x: number, y: number, s: number) => boolean, light: (cx: number, cy: number) => number, area = { x: 8, y: 8, w: 48 }) {
  const out: Cell[] = []
  const pitch = area.w / n, s = pitch * 0.78
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = area.x + i * pitch + (pitch - s) / 2, y = area.y + j * pitch + (pitch - s) / 2
    if (!inside(x, y, s)) continue
    const l = light(x + s / 2, y + s / 2)
    const t = (BAYER4[(j % 4) * 4 + (i % 4)] + 0.5) / 16
    if (l > t) out.push({ x, y, s, hot: l > 0.8 })
  }
  return out
}

const inCircle = (cx: number, cy: number, r: number) => (x: number, y: number, s: number) =>
  [[x, y], [x + s, y], [x, y + s], [x + s, y + s]].every(([a, b]) => Math.hypot(a - cx, b - cy) <= r)

let uidSeq = 0

export function Mark({ id, size = 40, ink = "#F4F4F2", hot = "#F5C400" }: { id: MarkId; size?: number; ink?: string; hot?: string }) {
  const tray = size < 24
  const vb = { width: size, height: size, viewBox: "0 0 64 64", "aria-hidden": "true" as const }
  if (id === "disc") {
    const light = (x: number, y: number) => 1.22 - Math.hypot(x - 19, y - 19) / 34
    const list = tray
      ? cells(4, inCircle(32, 32, 19), (x, y) => (x + y < 66 ? 1 : 0.45), { x: 14, y: 14, w: 36 })
      : cells(9, inCircle(32, 32, 21), light, { x: 11, y: 11, w: 42 }).map((c) => ({ ...c, hot: light(c.x + c.s / 2, c.y + c.s / 2) > 0.92 }))
    return <svg {...vb}><circle cx="32" cy="32" r="28" fill="none" stroke={ink} stroke-width={tray ? 5 : 3.5} />{list.map((c) => <rect x={c.x} y={c.y} width={c.s} height={c.s} rx={tray ? 0.8 : 0.9} fill={c.hot ? hot : ink} />)}</svg>
  }
  if (id === "bezel") {
    if (tray) return <svg {...vb}><circle cx="32" cy="32" r="22" fill="none" stroke={ink} stroke-width="8" stroke-dasharray="5.2 3.4" /><path d="M 12.9 43 A 22 22 0 0 1 43 12.9" fill="none" stroke={hot} stroke-width="8" /><circle cx="32" cy="32" r="8.5" fill={ink} /></svg>
    const inBand = (x: number, y: number, s: number) => [[x, y], [x + s, y], [x, y + s], [x + s, y + s]].every(([a, b]) => { const d = Math.hypot(a - 32, b - 32); return d <= 29.5 && d >= 16 })
    const lit = (x: number, y: number) => (Math.cos(Math.atan2(y - 32, x - 32) + 2.36) + 1) / 2
    const list = cells(12, inBand, (x, y) => 0.42 + 0.7 * lit(x, y), { x: 2, y: 2, w: 60 }).map((c) => ({ ...c, hot: lit(c.x + c.s / 2, c.y + c.s / 2) > 0.72 }))
    return <svg {...vb}>{list.map((c) => <rect x={c.x} y={c.y} width={c.s} height={c.s} rx="0.8" fill={c.hot ? hot : ink} />)}<circle cx="32" cy="32" r="8" fill={ink} /></svg>
  }
  const uid = `lvc${++uidSeq}`
  const inSquare = (x: number, y: number, s: number) => x >= 12 && y >= 12 && x + s <= 52 && y + s <= 52
  const list = cells(tray ? 5 : 8, inSquare, (x, y) => { const d = Math.abs((x - 12) - (52 - y)) / 40; return 1.05 - d * 1.6 }, { x: 12, y: 12, w: 40 })
  return <svg {...vb}><defs><clipPath id={uid}><rect x="6" y="6" width="52" height="52" rx="13" /></clipPath></defs><rect x="6" y="6" width="52" height="52" rx="13" fill="none" stroke={ink} stroke-width={tray ? 5 : 3.5} /><g clip-path={`url(#${uid})`}>{list.map((c) => <rect x={c.x} y={c.y} width={c.s} height={c.s} rx="0.9" fill={c.hot ? hot : ink} />)}</g></svg>
}
