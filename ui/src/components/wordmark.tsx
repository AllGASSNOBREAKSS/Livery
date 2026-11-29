import { Mark3D } from "@/components/marks"
import { LOOK } from "@/lib/looks"

/**
 * The Livery mark turning in 3D, and the name "Livery" in Shadow of the Deads, which stretches in on load
 * and then breathes (index.css `.lv-spin`, `.lv-brand`). Both stop when Livery's Animations switch is off;
 * the OS reduced-motion setting is not consulted, so the brand stays animated on PCs that turn Windows
 * animations off.
 */
export function Wordmark({ size = 20 }: { size?: number }) {
  return (
    <span className="flex items-center gap-2.5" data-testid="wordmark">
      <Mark3D id={LOOK.mark} size={size + 4} ink={LOOK.tok.text} hot={LOOK.tok.accent} />
      <span className="lv-brand" style={{ fontSize: size + 2 }} data-testid="wordmark-text">Livery</span>
    </span>
  )
}
