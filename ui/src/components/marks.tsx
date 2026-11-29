import { useId, type CSSProperties } from "react"

// Ported from the approved previews (src/previews/marks.tsx). Keep the cell rule strict: a cell is drawn
// only when its whole square lies inside the shape.

/**
 * Grain, refined. The v1 mark drew dither cells on a 12×12 grid and only *roughly* cut them to a circle,
 * so corner cells poked outside the ring ("sparkles going outside the circle").
 * Here every cell is kept only if its whole square lies inside the shape, with a gap before the ring,
 * so the edge is always clean. Under 24 px a simpler tray drawing is used so it never turns to mush.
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

/** Diagonal shimmer: each full-size cell gets a delay by its position, so a soft wave crosses the mark
 * from the top-left (the CSS only animates cells inside the turning `.lv-spin` mark). */
const wave = (c: Cell): CSSProperties => ({ ["--lv-d" as string]: `${(((c.x + c.y) / 128) * 0.9).toFixed(2)}s` })

const inCircle = (cx: number, cy: number, r: number) => (x: number, y: number, s: number) =>
  [[x, y], [x + s, y], [x, y + s], [x + s, y + s]].every(([a, b]) => Math.hypot(a - cx, b - cy) <= r)

/** `tray` forces the simplified tray drawing (icon export renders it at 32 px for Windows to scale down). */
export function Mark({ id, size = 40, ink = "#F4F4F2", hot = "#F5C400", mono = false, tray: forceTray }: { id: MarkId; size?: number; ink?: string; hot?: string; mono?: boolean; tray?: boolean }) {
  const uid = useId().replace(/:/g, "")
  const H = mono ? ink : hot
  const tray = forceTray ?? size < 24
  const vb = { width: size, height: size, viewBox: "0 0 64 64", role: "img" as const }

  if (id === "disc") {
    // ring + dithered disc lit from the top-left: dense near the light (yellow), thinning to the lower right.
    // Every cell lies fully inside r=21 (ring inner edge at ~26), so nothing ever crosses the ring.
    const light = (x: number, y: number) => 1.22 - Math.hypot(x - 19, y - 19) / 34
    const list = tray
      ? cells(4, inCircle(32, 32, 19), (x, y) => (x + y < 66 ? 1 : 0.45), { x: 14, y: 14, w: 36 })
      : cells(9, inCircle(32, 32, 21), light, { x: 11, y: 11, w: 42 }).map((c) => ({ ...c, hot: light(c.x + c.s / 2, c.y + c.s / 2) > 0.92 }))
    return (
      <svg {...vb} aria-label="Livery">
        <circle cx="32" cy="32" r="28" fill="none" stroke={ink} strokeWidth={tray ? 5 : 3.5} />
        {list.map((c, k) => <rect key={k} className={tray ? undefined : "lv-cell"} style={tray ? undefined : wave(c)} x={c.x} y={c.y} width={c.s} height={c.s} rx={tray ? 0.8 : 0.9} fill={c.hot ? H : ink} />)}
      </svg>
    )
  }
  if (id === "bezel") {
    // instrument bezel: a dithered ring, dense and yellow on the lit top-left arc, thinning round the dial; solid hub
    if (tray) return (
      <svg {...vb} aria-label="Livery">
        <circle cx="32" cy="32" r="22" fill="none" stroke={ink} strokeWidth="8" strokeDasharray="5.2 3.4" />
        <path d="M 12.9 43 A 22 22 0 0 1 43 12.9" fill="none" stroke={H} strokeWidth="8" />
        <circle cx="32" cy="32" r="8.5" fill={ink} />
      </svg>
    )
    const inBand = (x: number, y: number, s: number) => [[x, y], [x + s, y], [x, y + s], [x + s, y + s]].every(([a, b]) => { const d = Math.hypot(a - 32, b - 32); return d <= 29.5 && d >= 16 })
    const lit = (x: number, y: number) => (Math.cos(Math.atan2(y - 32, x - 32) + 2.36) + 1) / 2
    const list = cells(12, inBand, (x, y) => 0.42 + 0.7 * lit(x, y), { x: 2, y: 2, w: 60 }).map((c) => ({ ...c, hot: lit(c.x + c.s / 2, c.y + c.s / 2) > 0.72 }))
    return (
      <svg {...vb} aria-label="Livery">
        {list.map((c, k) => <rect key={k} className="lv-cell" style={wave(c)} x={c.x} y={c.y} width={c.s} height={c.s} rx="0.8" fill={c.hot ? H : ink} />)}
        <circle cx="32" cy="32" r="8" fill={ink} />
      </svg>
    )
  }
  // stripe: rounded swatch with a diagonal livery stripe made of dither; the stripe's spine is yellow
  const inSquare = (x: number, y: number, s: number) => x >= 12 && y >= 12 && x + s <= 52 && y + s <= 52
  const list = cells(tray ? 5 : 8, inSquare, (x, y) => { const d = Math.abs((x - 12) - (52 - y)) / 40; return 1.05 - d * 1.6 }, { x: 12, y: 12, w: 40 })
  return (
    <svg {...vb} aria-label="Livery">
      <defs><clipPath id={`c${uid}`}><rect x="6" y="6" width="52" height="52" rx="13" /></clipPath></defs>
      <rect x="6" y="6" width="52" height="52" rx="13" fill="none" stroke={ink} strokeWidth={tray ? 5 : 3.5} />
      <g clipPath={`url(#c${uid})`}>{list.map((c, k) => <rect key={k} className={tray ? undefined : "lv-cell"} style={tray ? undefined : wave(c)} x={c.x} y={c.y} width={c.s} height={c.s} rx="0.9" fill={c.hot ? H : ink} />)}</g>
    </svg>
  )
}

/**
 * The in-app mark: rests, makes one smooth eased 3D turn with a slight tilt, rests again, and a soft light
 * passes over its dither cells (10 s cycle, transform/opacity only; CSS `.lv-spin` in index.css). A tiny
 * accent glow sits on the stage. Livery's Animations switch stops it (html[data-motion="off"]); a hidden window pauses it.
 */
export function Mark3D({ id, size = 40, ink, hot }: { id: MarkId; size?: number; ink?: string; hot?: string }) {
  return (
    <span className="lv-spin-stage lv-glow-mark" data-testid="mark-spin">
      <span className="lv-spin"><Mark id={id} size={size} ink={ink} hot={hot} /></span>
    </span>
  )
}
