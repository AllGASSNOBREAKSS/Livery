import { useReducedMotion } from "motion/react"
import Letter3DSwap from "@/components/fancy/text/letter-3d-swap"
import { Mark3D } from "@/components/marks"
import type { Look } from "@/lib/looks"

/** The look's mark plus "Livery" in the look's font. Letters flip from the top on hover. */
export function Wordmark({ look, size = 20 }: { look: Look; size?: number }) {
  const reduce = useReducedMotion()
  const text = { ...look.display, fontSize: size, fontFamily: look.font, lineHeight: 1 }
  return (
    <span className="flex items-center gap-2.5" data-testid="wordmark">
      <Mark3D key={look.id} id={look.mark} size={size + 4} ink={look.tok.text} hot={look.tok.accent} />
      <span style={text}>
        {reduce
          ? <span>Livery</span>
          : <Letter3DSwap as="span" mainClassName="leading-none" rotateDirection="top" staggerDuration={0.035} staggerFrom="first"
              transition={{ type: "spring", damping: 26, stiffness: 260 }} frontFaceClassName="" secondFaceClassName="">
              Livery
            </Letter3DSwap>}
      </span>
    </span>
  )
}
