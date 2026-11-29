import { useEffect, useState } from "react"
import { Dither } from "@/components/ui/dither"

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
 * Swatchbook's dither (light or dark palette): graphite on the table, strongest at the right, never behind body text (panels are
 * opaque). Capped at 24 fps, paused when the window is hidden or unfocused for 5 s, or Animations is off.
 */
export function LookDither({ animate, dark = false }: { animate: boolean; dark?: boolean }) {
  const idle = useIdleWindow()
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 -z-10" style={{ maskImage: "linear-gradient(90deg,rgba(0,0,0,.35),#000 85%)" }} data-testid="dither">
      <Dither pattern="contour" colors={dark ? ["#141518", "#1C1E22", "#272A2F", "#33373D"] : ["#D9DBDF", "#BFC3C9", "#9AA0A8", "#6F767F"]} dotSize={2} intensity={1.15} speed={0.12} fps={FPS} paused={idle || !animate} />
    </div>
  )
}
