import { useId } from "react"
import { cn } from "@/lib/utils"

export const YELLOW = "#F5D30A"

export type NameId = "veneer" | "livery" | "lacquer" | "sheen"
export const NAMES: { id: NameId; name: string; line: string; note: string }[] = [
  { id: "livery", name: "Livery", line: "The custom paint job on a race car or jet. Your AI apps get one.", note: "Chosen. Flight-sim livery tools use the word, different market." },
  { id: "veneer", name: "Veneer", line: "A thin, beautiful layer laid over a surface.", note: "Runner-up." },
  { id: "lacquer", name: "Lacquer", line: "A glossy clear finish. Short, premium, a little dangerous.", note: "Not checked yet." },
  { id: "sheen", name: "Sheen", line: "The light that runs across polished glass.", note: "Not checked yet." },
]

export type LogoId = "pane" | "lens" | "layers" | "grain"
export const LOGOS: { id: LogoId; name: string; idea: string }[] = [
  { id: "pane", name: "Pane", idea: "A rounded pane of glass with a moving glare streak." },
  { id: "lens", name: "Lens", idea: "A clear ring with a yellow light point that orbits." },
  { id: "layers", name: "Layers", idea: "A glass sheet sliding over an app window." },
  { id: "grain", name: "Grain", idea: "A dithered disc, half lit, built from pixels." },
]

type LogoProps = {
  id: LogoId
  size?: number
  animated?: boolean
  mono?: boolean
  /** colour of the main strokes; defaults to white */
  ink?: string
  className?: string
}

/** All four marks are plain SVG so they survive 16 px, ICO export and tray use. */
export function Logo({ id, size = 48, animated = true, mono = false, ink = "#FFFFFF", className }: LogoProps) {
  const uid = useId().replace(/:/g, "")
  const accent = mono ? ink : YELLOW
  const anim = animated ? "" : "paused"
  const common = { width: size, height: size, viewBox: "0 0 64 64", className: cn("shrink-0", className), role: "img" as const }

  if (id === "pane") {
    return (
      <svg {...common} aria-label="Pane logo">
        <defs>
          <clipPath id={`c${uid}`}><rect x="6" y="6" width="52" height="52" rx="15" /></clipPath>
          <linearGradient id={`g${uid}`} x1="0" x2="1" y1="0" y2="1">
            <stop offset="0" stopColor={ink} stopOpacity=".22" />
            <stop offset="1" stopColor={ink} stopOpacity=".04" />
          </linearGradient>
        </defs>
        <rect x="6" y="6" width="52" height="52" rx="15" fill={`url(#g${uid})`} stroke={ink} strokeWidth="3.5" />
        <g clipPath={`url(#c${uid})`}>
          <rect x="0" y="0" width="9" height="64" fill={accent} fillOpacity=".95" style={{ transform: "translateX(26px) skewX(-25deg)", animation: "glare 3.2s cubic-bezier(.6,0,.2,1) infinite", animationPlayState: anim }} />
        </g>
      </svg>
    )
  }
  if (id === "lens") {
    return (
      <svg {...common} aria-label="Lens logo">
        <circle cx="32" cy="32" r="22" fill="none" stroke={ink} strokeWidth="5" />
        <circle cx="32" cy="32" r="11" fill={ink} fillOpacity=".12" />
        <g style={{ transformOrigin: "32px 32px", animation: "orbit 4s linear infinite", animationPlayState: anim }}>
          <circle cx="47.5" cy="16.5" r="6" fill={accent} />
        </g>
      </svg>
    )
  }
  if (id === "layers") {
    return (
      <svg {...common} aria-label="Layers logo">
        <rect x="6" y="12" width="40" height="34" rx="8" fill="none" stroke={ink} strokeOpacity=".55" strokeWidth="3.5" />
        <g style={{ animation: "slide 3.6s ease-in-out infinite", animationPlayState: anim }}>
          <rect x="18" y="20" width="40" height="34" rx="8" fill={ink} fillOpacity=".14" stroke={ink} strokeWidth="3.5" />
          <rect x="18" y="20" width="40" height="7" rx="3.5" fill={accent} />
        </g>
      </svg>
    )
  }
  // grain: 8x8 bayer dither disc
  const bayer = [0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36, 14, 46, 6, 38, 60, 28, 52, 20, 62, 30, 54, 22, 3, 35, 11, 43, 1, 33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25, 15, 47, 7, 39, 13, 45, 5, 37, 63, 31, 55, 23, 61, 29, 53, 21]
  const cells: { x: number; y: number; on: boolean; lit: boolean }[] = []
  const n = 12
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const cx = (i + 0.5) / n - 0.5, cy = (j + 0.5) / n - 0.5
    const d = Math.hypot(cx, cy)
    if (d > 0.5) continue
    const light = Math.max(0, Math.min(1, 1 - (cx + cy + 0.55)))
    const t = bayer[(j % 8) * 8 + (i % 8)] / 64
    cells.push({ x: 4 + i * (56 / n), y: 4 + j * (56 / n), on: light > t, lit: light > 0.78 })
  }
  return (
    <svg {...common} aria-label="Grain logo">
      <g style={{ animation: "shimmer 2.4s steps(4) infinite", animationPlayState: anim }}>
        {cells.map((c, k) => c.on && (
          <rect key={k} x={c.x} y={c.y} width={56 / n - 0.8} height={56 / n - 0.8} rx="0.6" fill={c.lit ? accent : ink} />
        ))}
      </g>
      <circle cx="32" cy="32" r="28" fill="none" stroke={ink} strokeOpacity=".35" strokeWidth="1.5" />
    </svg>
  )
}

export function Wordmark({ name, className }: { name: string; className?: string }) {
  return <span className={cn("font-semibold tracking-[-0.02em]", className)}>{name}</span>
}
