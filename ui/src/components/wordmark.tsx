import { MotionConfig } from "motion/react"
import Letter3DSwap from "@/components/fancy/text/letter-3d-swap"
import { Mark3D } from "@/components/marks"
import type { Look } from "@/lib/looks"

/**
 * The look's mark plus "Livery" in the look's font. Letters flip from the top on hover; the mark and the
 * letters glow softly in the look's accent and breathe (index.css `.lv-glow`, `.lv-glow-text`).
 * `motion` is Livery's own Animations switch. The OS reduced-motion setting is not consulted here, so the
 * brand stays animated on PCs that turn Windows animations off.
 */
export function Wordmark({ look, size = 20, motion = true }: { look: Look; size?: number; motion?: boolean }) {
  const text = { ...look.display, fontSize: size, fontFamily: look.font, lineHeight: 1 }
  return (
    <MotionConfig reducedMotion={motion ? "never" : "always"}>
      <span className="flex items-center gap-2.5" data-testid="wordmark">
        <Mark3D key={look.id} id={look.mark} size={size + 4} ink={look.tok.text} hot={look.tok.accent} motion={motion} glow />
        <span style={text} className="lv-glow-text" data-testid="wordmark-text">
          {!motion
            ? <span>Livery</span>
            : <Letter3DSwap as="span" mainClassName="leading-none" rotateDirection="top" staggerDuration={0.035} staggerFrom="first"
                transition={{ type: "spring", damping: 26, stiffness: 260 }} frontFaceClassName="" secondFaceClassName="">
                Livery
              </Letter3DSwap>}
        </span>
      </span>
    </MotionConfig>
  )
}
