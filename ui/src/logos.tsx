// Official brand marks from LobeHub's AI icon set (@lobehub/icons-static-svg, MIT).
// Shown only to identify each app the user has installed (nominative use).
import claude from "@lobehub/icons-static-svg/icons/claude-color.svg?raw"
import openai from "@lobehub/icons-static-svg/icons/openai.svg?raw"
import codex from "@lobehub/icons-static-svg/icons/codex-color.svg?raw"
import kimi from "@lobehub/icons-static-svg/icons/kimi-color.svg?raw"
import deepseek from "@lobehub/icons-static-svg/icons/deepseek-color.svg?raw"
import ollama from "@lobehub/icons-static-svg/icons/ollama.svg?raw"
import antigravity from "@lobehub/icons-static-svg/icons/antigravity-color.svg?raw"
import opencode from "@lobehub/icons-static-svg/icons/opencode.svg?raw"
import gemini from "@lobehub/icons-static-svg/icons/gemini-color.svg?raw"
import grok from "@lobehub/icons-static-svg/icons/grok.svg?raw"
import cursor from "@lobehub/icons-static-svg/icons/cursor.svg?raw"
import hermes from "@lobehub/icons-static-svg/icons/hermesagent.svg?raw"
import { cn } from "@/lib/utils"

export const BRAND_SVG: Record<string, string> = { claude, chatgpt: openai, codex, kimi, deepseek, ollama, antigravity, opencode, gemini, grok, cursor, hermes, "antigravity-ide": antigravity }

const sized = (svg: string) => svg.replace(/height="1em"/, 'height="100%"').replace(/width="1em"/, 'width="100%"')

export function BrandLogo({ id, size = 20, className, tile = false, dim = false }: { id: string; size?: number; className?: string; tile?: boolean; dim?: boolean }) {
  const svg = BRAND_SVG[id]
  const mark = svg
    ? <span aria-hidden className="block" style={{ width: size, height: size }} dangerouslySetInnerHTML={{ __html: sized(svg) }} />
    : <span className="font-semibold">{id[0]?.toUpperCase()}</span>
  if (!tile) return <span className={cn("inline-grid place-items-center text-white", dim && "opacity-40 grayscale", className)}>{mark}</span>
  return (
    <span className={cn("grid shrink-0 place-items-center rounded-[11px] border border-white/12 bg-gradient-to-b from-white/14 to-white/4 text-white shadow-[inset_0_1px_0_rgba(255,255,255,.18)]", dim && "opacity-45 grayscale", className)}
      style={{ width: size + 18, height: size + 18 }}>
      {mark}
    </span>
  )
}
