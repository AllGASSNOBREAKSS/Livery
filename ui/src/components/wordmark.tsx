import { Mark3D } from "@/components/marks"
import { LOOK } from "@/lib/looks"

/**
 * The Livery mark (a gentle eased 3D turn with long rests, then a soft light over its dither cells; index.css
 * `.lv-spin`) and the name "Livery" in Coolvetica bold with no effects. The mark stops when Livery's Animations
 * switch is off and pauses while the window is hidden. Colours follow the light/dark palette (currentColor).
 */
export function Wordmark({ size = 20 }: { size?: number }) {
  return (
    <span className="flex items-center gap-2.5 text-ink" data-testid="wordmark">
      <Mark3D id={LOOK.mark} size={size + 4} ink="currentColor" hot={LOOK.tok.accent} />
      <span className="lv-brand" style={{ fontSize: size + 1 }} data-testid="wordmark-text">Livery</span>
    </span>
  )
}
