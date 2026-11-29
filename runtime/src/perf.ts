import { send } from "./bridge"
import { blurCount } from "./takeover"

/**
 * Frame-time guard without an idle cost. Nothing runs while the user isn't doing anything: a short
 * requestAnimationFrame sample (1.5 s) only starts after real input (scroll, wheel, key, pointer).
 * If average frame time stays above 25 ms for 3 s of sampling, the engine is told to degrade this
 * host (blur −40 %, effects off).
 */
const SAMPLE_MS = 1500
let sampling = false
let slowMs = 0
let degraded = false
let lastInput = 0
let extraBlur = 0

function sample() {
  if (sampling || document.hidden) return
  sampling = true
  const frames: number[] = []
  let prev = performance.now()
  const t0 = prev
  const step = (now: number) => {
    frames.push(now - prev)
    prev = now
    if (now - t0 < SAMPLE_MS && !document.hidden) { requestAnimationFrame(step); return }
    sampling = false
    if (frames.length < 5) return
    const avg = frames.reduce((a, b) => a + b, 0) / frames.length
    const worst = Math.max(...frames)
    if (avg > 25) slowMs += now - t0
    else slowMs = Math.max(0, slowMs - (now - t0))
    const shouldDegrade = slowMs >= 3000
    if (shouldDegrade && !degraded) degraded = true
    send({ type: "perf", perf: { frameMs: Math.round(avg * 10) / 10, worstMs: Math.round(worst), blurLayers: blurCount() + extraBlur, degraded } })
  }
  requestAnimationFrame(step)
}

function onInput() {
  const now = performance.now()
  if (now - lastInput < 4000) return
  lastInput = now
  sample()
}

const EVENTS = ["wheel", "keydown", "pointerdown", "scroll"] as const

export function startPerf() {
  for (const e of EVENTS) addEventListener(e, onInput, { passive: true, capture: true })
}

export function stopPerf() {
  for (const e of EVENTS) removeEventListener(e, onInput, { capture: true } as EventListenerOptions)
}

/** The open corner panel counts as one blur layer. */
export function setExtraBlur(n: number) { extraBlur = n }
export function resetDegraded() { degraded = false; slowMs = 0 }
