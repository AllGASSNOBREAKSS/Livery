import { useState, type CSSProperties, type ReactNode } from "react"
import { ArrowUp, Plus } from "lucide-react"
import { mediaUrl } from "@/lib/engine"
import { BUILTIN } from "@/wallart"
import { useStore, type Background } from "@/store"
import { inkFor, surfaceStyle } from "@/lib/look"
import { cn } from "@/lib/utils"

/** Local stand-in art for built-in backgrounds, used if the engine has no thumbnail. */
function fallbackFor(id: string) {
  const [group, key] = [id.slice(0, id.indexOf(":")), id.slice(id.indexOf(":") + 1)]
  return group === "builtin" ? BUILTIN.find((b) => b.id === key)?.src || "" : ""
}

/** Thumbnail image for a background, with a quiet placeholder when there is none. */
export function Thumb({ bg, className, style }: { bg: Pick<Background, "id" | "thumb">; className?: string; style?: CSSProperties }) {
  const [failed, setFailed] = useState(false)
  const src = !failed && bg.thumb ? mediaUrl(bg.thumb) : fallbackFor(bg.id)
  if (!src) return <div className={cn("absolute inset-0 bg-gradient-to-br from-white/10 to-white/[0.02]", className)} style={style} />
  return <img src={src} alt="" draggable={false} onError={() => setFailed(true)} className={cn("absolute inset-0 size-full object-cover", className)} style={style} />
}

/** The current wallpaper with its opacity, blur and dim, or the theme's own art when the backdrop is off. */
export function CurrentWallpaper({ className, children }: { className?: string; children?: ReactNode }) {
  const s = useStore()
  const c = s.config
  const bg = s.backgrounds.find((b) => b.id === c.wallpaper)
  const showWall = c.backdrop && c.wallpaper !== "theme" && !!bg
  const t = s.theme
  const ink = inkFor(t)
  return (
    <div className={cn("relative isolate overflow-hidden", className)} style={{ background: t.wall }}>
      {showWall && (
        <div className="absolute inset-0 -z-10 bg-black">
          <Thumb bg={bg} className="scale-105" style={{ opacity: c.opacity / 100, filter: c.blur ? `blur(${c.blur / 2}px)` : undefined }} />
          <div className="absolute inset-0" style={{ background: `rgba(0,0,0,${c.dim / 100})` }} />
        </div>
      )}
      {/* a tiny AI app wearing the theme */}
      <div className="absolute inset-0 flex" style={{ color: ink }}>
        <aside className="flex w-[22%] flex-col gap-2 p-3 text-[11px]" style={surfaceStyle(t.nav)}>
          <span className="flex items-center gap-1.5 rounded-md px-2 py-1" style={{ background: "rgba(127,127,127,.18)" }}><Plus className="size-3" /> New chat</span>
          {["Trip ideas", "Fix the build", "Weekly notes"].map((x) => <span key={x} className="truncate px-2 opacity-70">{x}</span>)}
        </aside>
        <div className="flex min-w-0 flex-1 flex-col justify-end gap-3 p-4">
          <div className="ml-auto max-w-[70%] rounded-xl px-3 py-2 text-[12px]" style={surfaceStyle(t.composer)}>Make every AI app look like this.</div>
          <div className="max-w-[80%] text-[12px] opacity-90">Done. Your theme and wallpaper are on.</div>
          <div className="flex h-10 items-center gap-2 px-3 text-[12px]" style={{ ...surfaceStyle(t.composer), borderRadius: t.composer.radius }}>
            <span className="opacity-60">Ask anything…</span>
            <span className="ml-auto grid size-6 place-items-center rounded-full" style={{ background: t.accent, color: t.onAccent }}><ArrowUp className="size-3.5" /></span>
          </div>
        </div>
      </div>
      {t.scanlines && <div className="pointer-events-none absolute inset-0" style={{ background: "repeating-linear-gradient(0deg,rgba(0,0,0,.25) 0 1px,transparent 1px 3px)" }} />}
      {children}
    </div>
  )
}
