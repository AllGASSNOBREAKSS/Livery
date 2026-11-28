import { useCallback, useEffect, useRef } from "preact/hooks"
import { toCanvas } from "html-to-image"

/**
 * macOS-style "genie" open/close.
 * 1. Snapshot the panel DOM into a canvas (html-to-image).
 * 2. Draw it as a WebGL triangle strip of ROWS slices.
 * 3. Per frame, bend the strip into a funnel that ends at the orb:
 *    phase A — the sides curve in toward the orb (bottom rows most);
 *    phase B — the whole image slides down the funnel and squeezes into the point.
 * Opening plays the same curve in reverse.
 */
const ROWS = 56
export const animationState = { path: 'idle', direction: '', frames: 0, duration: 0, worstMs: 0, active: false }

const VS = `attribute vec2 a_pos;attribute vec2 a_uv;uniform vec2 u_res;varying vec2 v_uv;
void main(){vec2 c=a_pos/u_res*2.0-1.0;gl_Position=vec4(c.x,-c.y,0.0,1.0);v_uv=a_uv;}`
const FS = `precision mediump float;varying vec2 v_uv;uniform sampler2D u_tex;uniform float u_a;
void main(){vec4 c=texture2D(u_tex,v_uv);gl_FragColor=vec4(c.rgb,c.a)*u_a;}`

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const smooth = (x: number) => x * x * (3 - 2 * x)
const easeOut = (x: number) => 1 - Math.pow(1 - x, 3)
const easeIn = (x: number) => x * x * x

type Rect = { x: number; y: number; w: number; h: number }
type GL = { gl: WebGLRenderingContext; pos: WebGLBuffer; uv: WebGLBuffer; tex: WebGLTexture; uRes: WebGLUniformLocation; uA: WebGLUniformLocation }

export function useGenie() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const glRef = useRef<GL | null>(null)
  const cache = useRef<{ key: string; canvas: HTMLCanvasElement } | null>(null)
  const raf = useRef(0)
  const finish = useRef<(() => void) | null>(null)

  const init = useCallback(() => {
    if (glRef.current || !canvasRef.current) return glRef.current
    const gl = canvasRef.current.getContext("webgl", { premultipliedAlpha: true, alpha: true, antialias: true })
    if (!gl) return null
    const sh = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); return s }
    const prog = gl.createProgram()!
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog); gl.useProgram(prog)
    const pos = gl.createBuffer()!, uv = gl.createBuffer()!
    const uvs = new Float32Array((ROWS + 1) * 4)
    for (let k = 0; k <= ROWS; k++) { const r = k / ROWS; uvs.set([0, r, 1, r], k * 4) }
    gl.bindBuffer(gl.ARRAY_BUFFER, uv); gl.bufferData(gl.ARRAY_BUFFER, uvs, gl.STATIC_DRAW)
    const aUv = gl.getAttribLocation(prog, "a_uv"); gl.enableVertexAttribArray(aUv); gl.vertexAttribPointer(aUv, 2, gl.FLOAT, false, 0, 0)
    gl.bindBuffer(gl.ARRAY_BUFFER, pos)
    const aPos = gl.getAttribLocation(prog, "a_pos"); gl.enableVertexAttribArray(aPos); gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0)
    const tex = gl.createTexture()!
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
    glRef.current = { gl, pos, uv, tex, uRes: gl.getUniformLocation(prog, "u_res")!, uA: gl.getUniformLocation(prog, "u_a")! }
    return glRef.current
  }, [])

  /** Snapshot a node; reuse the last one when `key` matches. */
  const snapshot = useCallback(async (node: HTMLElement, key: string) => {
    if (cache.current?.key === key) return cache.current.canvas
    const canvas = await toCanvas(node, { pixelRatio: Math.min(2, window.devicePixelRatio || 1), cacheBust: false, skipAutoScale: true, style: { visibility: "visible" }, skipFonts: true, includeStyleProperties: Array.from(getComputedStyle(document.documentElement)).filter(p => p !== "visibility" && p !== "backdrop-filter" && p !== "-webkit-backdrop-filter") })
    cache.current = { key, canvas }
    return canvas
  }, [])

  const play = useCallback(async (opts: { image: HTMLCanvasElement; panel: Rect; target: { x: number; y: number }; open: boolean; duration?: number; onFirstFrame?: () => void; onBeforeHide?: () => void }) => {
    const g = init(); const cv = canvasRef.current
    if (!g || !cv) throw new Error("WebGL unavailable")
    const { gl } = g
    const parent = cv.parentElement!
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const W = parent.clientWidth, H = parent.clientHeight
    cv.width = W * dpr; cv.height = H * dpr
    gl.viewport(0, 0, cv.width, cv.height)
    gl.uniform2f(g.uRes, W, H)
    gl.bindTexture(gl.TEXTURE_2D, g.tex)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, opts.image)

    const { x: x0, y: y0, w: pw, h: ph } = opts.panel
    const { x: tx, y: ty } = opts.target
    const tw = 10
    const verts = new Float32Array((ROWS + 1) * 4)
    const frame = (p: number) => {
      const curve = clamp((1 - p) * 2.4)            // phase A: sides bend in
      const slide = smooth(clamp(((1 - p) - 0.3) / 0.7)) // phase B: slide into the point
      for (let k = 0; k <= ROWS; k++) {
        const r = k / ROWS
        const Y = Math.min(y0 + r * ph + slide * (ty - y0), ty)
        const f = smooth(clamp((Y - y0) / Math.max(1, ty - y0)))
        const amt = Math.pow(f, 0.9) * curve
        const L = x0 + (tx - tw / 2 - x0) * amt
        const R = x0 + pw + (tx + tw / 2 - (x0 + pw)) * amt
        verts.set([L, Y, R, Y], k * 4)
      }
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT)
      gl.bindBuffer(gl.ARRAY_BUFFER, g.pos); gl.bufferData(gl.ARRAY_BUFFER, verts, gl.DYNAMIC_DRAW)
      gl.uniform1f(g.uA, smooth(clamp(p / 0.12)))
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, (ROWS + 1) * 2)
    }

    cancelAnimationFrame(raf.current)
    const dur = opts.duration ?? (opts.open ? 560 : 500)
    cv.style.opacity = "1"
    Object.assign(animationState, {path:'webgl',direction:opts.open?'open':'close',frames:0,duration:dur,worstMs:0,active:true})
    await new Promise<void>((done) => {
      finish.current = done
      const t0 = performance.now()
      let previous = t0
      let first = true
      const tick = (now: number) => {
        animationState.frames++
        animationState.worstMs = Math.max(animationState.worstMs, now - previous)
        previous = now
        const u = clamp((now - t0) / dur)
        const p = opts.open ? easeOut(u) : 1 - easeIn(u)
        frame(p)
        if (first) { first = false; opts.onFirstFrame?.() }
        if (u < 1) raf.current = requestAnimationFrame(tick)
        else done()
      }
      raf.current = requestAnimationFrame(tick)
    })
    finish.current = null
    if (document.hidden) { cv.style.opacity = '0'; animationState.active = false; animationState.path = 'cancelled'; return }
    if (!document.hidden) opts.onBeforeHide?.()
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    cv.style.opacity = "0"
    animationState.active = false
    gl.clear(gl.COLOR_BUFFER_BIT)
  }, [init])

  useEffect(() => {
    const cancel = () => { if(document.hidden) { cancelAnimationFrame(raf.current); finish.current?.() } }
    document.addEventListener('visibilitychange',cancel)
    return () => { document.removeEventListener('visibilitychange',cancel); cancelAnimationFrame(raf.current); finish.current?.() }
  }, [])
  const invalidate = useCallback(() => { cache.current = null }, [])
  return { canvasRef, snapshot, play, invalidate }
}
