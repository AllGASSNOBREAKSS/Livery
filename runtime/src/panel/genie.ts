/**
 * macOS-style genie (ported from the approved previews). No snapshot and no WebGL: a static ghost
 * copy of the panel is pre-rendered into 40 strips that are always laid out (visibility hidden). Each
 * frame only writes `transform`: every strip gets a matrix3d that maps it onto its exact trapezoid of
 * the funnel (Heckbert's square→quad), so the outline has no stair-steps. Reversible mid-flight from
 * the current progress. The real panel and the ghost hand over with short opacity fades; the backdrop
 * blur is only on once the open has finished.
 */
export const STRIPS = 40
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const smooth = (x: number) => x * x * (3 - 2 * x)
const easeOut = (x: number) => 1 - Math.pow(1 - x, 3)
const easeInOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2)

type P = [number, number]
export function quad(w: number, h: number, [x0, y0]: P, [x1, y1]: P, [x2, y2]: P, [x3, y3]: P) {
  const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3
  const dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3
  let g = 0, k = 0
  const den = dx1 * dy2 - dx2 * dy1
  if (Math.abs(den) > 1e-9 && (Math.abs(dx3) > 1e-9 || Math.abs(dy3) > 1e-9)) {
    g = (dx3 * dy2 - dx2 * dy3) / den
    k = (dx1 * dy3 - dx3 * dy1) / den
  }
  const a = x1 - x0 + g * x1, b = x3 - x0 + k * x3, d = y1 - y0 + g * y1, e = y3 - y0 + k * y3
  return `matrix3d(${a / w},${d / w},0,${g / w},${b / h},${e / h},0,${k / h},0,0,1,0,${x0},${y0},0,1)`
}

export type Geometry = { x: number; y: number; w: number; h: number; tx: number; ty: number }

export class Genie {
  p = 0
  open = false
  private raf = 0
  private fade = 0
  private frames: number[] = []
  constructor(
    private real: HTMLElement,
    private wrap: HTMLElement,
    private strips: HTMLElement[],
    private geom: () => Geometry,
    private onSettle: (open: boolean) => void,
    private reduced: () => boolean,
  ) {
    this.show("none")
    this.frame(0)
  }

  /** Lays the strips out for the current box (called on resize and when the box changes). */
  layout() {
    const g = this.geom(), h = g.h / STRIPS
    this.strips.forEach((s, i) => { Object.assign(s.style, { left: `${g.x}px`, top: `${g.y + i * h}px`, width: `${g.w}px`, height: `${h}px` }); (s.firstElementChild as HTMLElement | null)?.style.setProperty("top", `${-i * h}px`) })
    Object.assign(this.real.style, { left: `${g.x}px`, top: `${g.y}px`, width: `${g.w}px`, height: `${g.h}px` })
    this.frame(this.p)
  }

  private frame(pv: number) {
    const g = this.geom(), h = g.h / STRIPS, tw = 6
    const curve = clamp((1 - pv) * 2.2)
    const slide = smooth(clamp(((1 - pv) - 0.28) / 0.72))
    const rowY = (r: number) => Math.min(g.y + r * g.h + slide * (g.ty - g.y), g.ty)
    const edges = (Y: number) => {
      const f = smooth(clamp((Y - g.y) / Math.max(1, g.ty - g.y)))
      const amt = Math.pow(f, 0.85) * curve
      return [g.x + (g.tx - tw / 2 - g.x) * amt, g.x + g.w + (g.tx + tw / 2 - (g.x + g.w)) * amt]
    }
    let [Lt, Rt] = edges(rowY(0))
    for (let i = 0; i < STRIPS; i++) {
      const Y0 = rowY(i / STRIPS), Y1 = rowY((i + 1) / STRIPS) + 0.6
      const [Lb, Rb] = edges(Y1 - 0.6)
      const ox = g.x, oy = g.y + i * h
      this.strips[i].style.transform = quad(g.w, h, [Lt - ox, Y0 - oy], [Rt - ox, Y0 - oy], [Rb - ox, Y1 - oy], [Lb - ox, Y1 - oy])
      Lt = Lb; Rt = Rb
    }
    this.wrap.style.opacity = String(smooth(clamp(pv / 0.1)))
  }

  private show(which: "real" | "strips" | "none") {
    clearTimeout(this.fade)
    const r = this.real.style
    r.transition = "none"; r.opacity = "1"
    r.visibility = which === "real" ? "visible" : "hidden"
    this.wrap.style.visibility = which === "strips" ? "visible" : "hidden"
  }

  private handToReal() {
    const r = this.real.style
    r.transition = "none"; r.opacity = "0"; r.visibility = "visible"
    this.real.dataset.blur = "on"
    requestAnimationFrame(() => { r.transition = "opacity 140ms linear"; r.opacity = "1" })
    this.fade = setTimeout(() => { this.wrap.style.visibility = "hidden" }, 160) as unknown as number
  }

  private handToGhost() {
    const r = this.real.style
    this.wrap.style.visibility = "visible"
    r.transition = "opacity 90ms linear"; r.opacity = "0"; r.pointerEvents = "none"
    this.fade = setTimeout(() => { r.visibility = "hidden"; r.opacity = "1"; r.transition = "none"; r.pointerEvents = "" }, 100) as unknown as number
  }

  run(to: 0 | 1) {
    cancelAnimationFrame(this.raf)
    this.open = to === 1
    if (this.reduced() || document.hidden) {
      this.p = to
      this.show(to ? "real" : "none")
      this.real.dataset.blur = to ? "on" : "off"
      this.onSettle(this.open)
      return
    }
    const from = this.p
    const dist = Math.abs(to - from)
    if (dist === 0) return
    const dur = (to ? 540 : 470) * dist
    clearTimeout(this.fade)
    this.frame(from)
    if (!to && from >= 1) this.handToGhost()
    else { this.show("strips"); this.real.dataset.blur = "off" }
    const t0 = performance.now()
    let last = t0
    this.frames = []
    const tick = (now: number) => {
      this.frames.push(now - last); last = now
      const u = clamp((now - t0) / dur)
      const e = to ? easeOut(u) : easeInOut(u)
      this.p = from + (to - from) * e
      this.frame(this.p)
      if (u < 1) { this.raf = requestAnimationFrame(tick); return }
      if (to) this.handToReal()
      else { this.show("none"); this.real.dataset.blur = "off" }
      this.onSettle(this.open)
    }
    this.raf = requestAnimationFrame(tick)
  }

  /**
   * Paints the ghost strips once, invisibly, so the first real open has nothing cold to raster
   * (the first open used to cost one ~250 ms frame). Called after mount and after the ghost changes.
   */
  warm() {
    if (this.animating() || this.open) return
    const w = this.wrap.style
    w.visibility = "visible"
    this.frame(0.5)
    w.opacity = "0.001"
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (this.animating() || this.open) return
      w.visibility = "hidden"
      this.frame(0)
    }))
  }

  toggle() { this.run(this.open ? 0 : 1) }
  animating() { return this.p > 0 && this.p < 1 }

  /** Test hook for frame-exact captures: one pose of the genie (0 closed, 1 open). */
  pose(pv: number) {
    cancelAnimationFrame(this.raf)
    this.p = pv
    this.frame(pv)
    this.show(pv >= 1 ? "real" : pv <= 0 ? "none" : "strips")
    this.real.dataset.blur = pv >= 1 ? "on" : "off"
  }

  /** Frame intervals (ms) of the last animation, for the perf check. */
  lastFrames() { return this.frames.slice(1) }

  destroy() { cancelAnimationFrame(this.raf); clearTimeout(this.fade) }
}
