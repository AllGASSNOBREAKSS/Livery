import { useEffect, useState, type CSSProperties } from "react"
import { Dither } from "@/components/ui/dither"
import type { LookId } from "@/lib/looks"

/** True once the window has been unfocused (or hidden) for `ms`. */
export function useIdleWindow(ms = 5000) {
  const [idle, setIdle] = useState(false)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const update = () => {
      clearTimeout(timer)
      if (document.hidden) { setIdle(true); return }
      if (document.hasFocus()) { setIdle(false); return }
      timer = setTimeout(() => setIdle(true), ms)
    }
    update()
    window.addEventListener("focus", update)
    window.addEventListener("blur", update)
    document.addEventListener("visibilitychange", update)
    return () => { clearTimeout(timer); window.removeEventListener("focus", update); window.removeEventListener("blur", update); document.removeEventListener("visibilitychange", update) }
  }, [ms])
  return idle
}

const FPS = 24

/**
 * Each look's dither texture, placed per the PRD so it never sits behind body text:
 * Paddock is a band behind the header, faded out before the content; Cockpit fills the window but only
 * shows in the gutters between opaque panels; Swatchbook is graphite on the table, strongest at the right.
 * Capped at 24 fps, paused when the window is hidden or unfocused for 5 s, static under reduced motion
 * (the Dither component holds its frame when `prefers-reduced-motion` is set).
 */
export function LookDither({ look, animate }: { look: LookId; animate: boolean }) {
  const idle = useIdleWindow()
  const paused = idle || !animate
  if (look === "paddock") {
    const mask: CSSProperties = {
      // The left 560 px hold the title and sentence, so the band only starts after them.
      maskImage: "linear-gradient(90deg,transparent 0,transparent 560px,#000 780px,#000 100%), linear-gradient(#000 55%,transparent)",
      maskComposite: "intersect", WebkitMaskComposite: "source-in",
    }
    return (
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[150px]" style={mask} data-testid="dither">
        <Dither pattern="dunes" colors={["#16171B", "#2A2C31", "#55585F", "#F5C400"]} dotSize={2} intensity={1} speed={0.25} fps={FPS} paused={paused} />
      </div>
    )
  }
  if (look === "cockpit") {
    return (
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10" data-testid="dither">
        <Dither pattern="horizon" colors={["#181A17", "#22261F", "#323729", "#4B5240"]} dotSize={2} intensity={0.9} speed={0.15} fps={FPS} paused={paused} />
      </div>
    )
  }
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 -z-10" style={{ maskImage: "linear-gradient(90deg,rgba(0,0,0,.35),#000 85%)" }} data-testid="dither">
      <Dither pattern="contour" colors={["#D9DBDF", "#BFC3C9", "#9AA0A8", "#6F767F"]} dotSize={2} intensity={1.15} speed={0.12} fps={FPS} paused={paused} />
    </div>
  )
}
