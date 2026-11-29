import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react"
import { ArrowUp, Folder, MessageSquare, Plus, Search, Settings } from "lucide-react"
import { thumbSources } from "@/lib/thumbs"
import { useStore, type Background } from "@/store"
import { inkFor, surfaceStyle, themeArt } from "@/lib/look"
import { LOOK } from "@/lib/looks"
import { Mark } from "@/components/marks"
import { themeById } from "@/themes"
import { cn } from "@/lib/utils"

/**
 * Thumbnail image for a background, with a quiet placeholder when there is none. Lazy-loaded and decoded
 * off the main thread; it fades in once loaded inside a box of fixed size, so a grid never jumps.
 */
export function Thumb({ bg, className, style, eager = false }: { bg: Pick<Background, "id" | "thumb">; className?: string; style?: CSSProperties; eager?: boolean }) {
  const [bad, setBad] = useState<string[]>([])
  const [loaded, setLoaded] = useState("")
  const ref = useRef<HTMLImageElement>(null)
  const { src: first, fallback } = thumbSources(bg)
  // A broken thumbnail falls back to the local stand-in, then to the quiet placeholder (never a broken-image icon).
  const src = [first, fallback].find((u) => u && !bad.includes(u)) || ""
  useEffect(() => { if (ref.current?.complete && ref.current.naturalWidth) setLoaded(src) }, [src])
  if (!src) return <div className={cn("absolute inset-0 bg-gradient-to-br from-white/10 to-white/[0.02]", className)} style={style} />
  return <img ref={ref} src={src} alt="" draggable={false} loading={eager ? "eager" : "lazy"} decoding="async" data-loaded={loaded === src ? "" : undefined}
    onLoad={() => setLoaded(src)} onError={() => setBad((b) => [...b, src])}
    className={cn("lv-thumb absolute inset-0 size-full object-cover", className)} style={style} />
}

/** Loads and decodes an image before it is shown, so a swap never paints a blank or half-drawn frame. */
async function preload(src: string, fallback?: string): Promise<string | null> {
  const tryOne = (url: string) => new Promise<boolean>((resolve) => {
    const img = new Image()
    img.decoding = "async"
    const done = (ok: boolean) => { clearTimeout(t); resolve(ok) }
    const t = setTimeout(() => done(img.complete && img.naturalWidth > 0), 2500)
    img.onerror = () => done(false)
    img.src = url
    img.decode().then(() => done(true), () => done(img.complete && img.naturalWidth > 0))
  })
  if (src && await tryOne(src)) return src
  if (fallback && fallback !== src && await tryOne(fallback)) return fallback
  return null
}

type Layer = { key: string; src?: string | null; background?: string; enter: boolean; leave?: boolean }

/**
 * Cross-fades between pictures (or CSS backgrounds). The next picture is fully decoded first, then fades in
 * over the current one in 250 ms (opacity only) and the old layer is dropped. Going to "nothing" fades the
 * current layer out. With Livery's Animations off the swap is instant (still preloaded).
 */
export function Crossfade({ id, src, fallback, background, className, layerClassName, layerStyle, imgClassName, imgStyle }: {
  id: string; src?: string | null; fallback?: string; background?: string
  className?: string; layerClassName?: string; layerStyle?: CSSProperties; imgClassName?: string; imgStyle?: CSSProperties
}) {
  const s = useStore()
  const animate = s.motion
  const empty = !src && !background
  const [layers, setLayers] = useState<Layer[]>(() => (empty ? [] : [{ key: id, src, background, enter: false }]))
  const latest = useRef(id)
  useEffect(() => {
    latest.current = id
    let cancelled = false
    const commit = (layer: Layer | null) => {
      if (cancelled || latest.current !== id) return
      setLayers((prev) => {
        const top = prev[prev.length - 1]
        if (layer && top && top.key === layer.key && !top.leave) return prev
        if (!layer) return animate ? prev.map((l) => ({ ...l, leave: true })) : []
        if (!animate || !top) return [{ ...layer, enter: false }]
        if (top.key === layer.key) return [{ ...top, enter: false, leave: false }]
        // Only what is on screen now stays under the new layer; it is dropped once the new one is in.
        return [...prev.filter((l) => l.key !== layer.key).slice(-1).map((l) => ({ ...l, enter: false })), layer]
      })
    }
    if (empty) commit(null)
    else if (background && !src) commit({ key: id, background, enter: true })
    else void preload(src || "", fallback).then((ok) => commit(ok ? { key: id, src: ok, background, enter: true } : { key: id, background: background || "transparent", enter: true }))
    return () => { cancelled = true }
  }, [id]) // eslint-disable-line react-hooks/exhaustive-deps
  const settle = (key: string, leaving?: boolean) => setLayers((prev) => {
    if (leaving) return prev.filter((l) => l.key !== key || !l.leave)
    const i = prev.findIndex((l) => l.key === key)
    return i < 0 ? prev : prev.slice(i).map((l) => (l.key === key ? { ...l, enter: false } : l))
  })
  return (
    <div aria-hidden className={cn("absolute inset-0", className)}>
      {layers.map((l) => (
        <div key={l.key} className={cn("lv-fade-layer", layerClassName)} data-enter={l.enter ? "" : undefined} data-leave={l.leave ? "" : undefined}
          style={{ ...layerStyle, background: l.background ?? layerStyle?.background }}
          onAnimationEnd={(e) => { if (e.target === e.currentTarget) settle(l.key, l.leave) }}>
          {l.src && <img src={l.src} alt="" draggable={false} decoding="async" className={cn("absolute inset-0 size-full object-cover", imgClassName)} style={imgStyle} />}
        </div>
      ))}
    </div>
  )
}

/**
 * Live preview: a stand-in AI dashboard (projects and conversations on the left, chat on the right)
 * wearing the current theme and wallpaper the way the real takeover does. It reads the store, so a theme
 * click shows here at once. Ported from the approved previews' MiniApp, without the genie panel.
 */
export function LivePreview({ className, themeId, children }: { className?: string; themeId?: string; children?: ReactNode }) {
  const s = useStore()
  const c = s.config
  const t = themeId ? themeById(themeId) : s.theme
  const bg = s.backgrounds.find((b) => b.id === c.wallpaper)
  const showWall = c.backdrop && c.wallpaper !== "theme" && !!bg
  const wallSrc = bg ? thumbSources(bg) : null
  const ink = inkFor(t)
  const muted = { color: ink, opacity: 0.66 }
  const look = LOOK
  const outline = t.card
  return (
    <div role="img" aria-label={`Live preview: ${t.name}${showWall ? ` with ${bg!.label}` : ""}`} data-testid="live-preview"
      className={cn("relative isolate overflow-hidden", className)} style={{ background: "#000", color: ink, fontFamily: "system-ui, 'Segoe UI', sans-serif" }}>
      {/* Theme art, then the wallpaper over it. Both cross-fade on change (decoded first, opacity only). */}
      <Crossfade id={`theme:${t.id}`} background={themeArt(t)} className="-z-20" />
      <Crossfade id={showWall ? `wall:${bg!.id}:${wallSrc!.src}` : "wall:none"} src={showWall ? wallSrc!.src : null} fallback={wallSrc?.fallback} className="-z-10"
        layerStyle={{ background: "#000" }} imgClassName="scale-105" imgStyle={{ opacity: c.opacity / 100, filter: c.blur ? `blur(${c.blur / 2}px)` : undefined }} />
      <div aria-hidden className="absolute inset-0 -z-10 transition-opacity duration-250" style={{ background: `rgba(0,0,0,${c.dim / 100})`, opacity: showWall ? 1 : 0 }} />
      <div aria-hidden className="absolute inset-0 flex">
        <aside className="flex w-[26%] max-w-[210px] min-w-[120px] shrink-0 flex-col gap-0.5 overflow-hidden p-2.5 text-[12.5px]" style={surfaceStyle(t.nav)}>
          <div className="flex items-center gap-2 rounded-md px-2 py-1.5" style={{ background: "rgba(127,127,127,.16)", outline: outline }}><Plus className="size-3.5 shrink-0" /><span className="truncate">New conversation</span></div>
          <div className="flex items-center gap-2 px-2 py-1.5" style={muted}><Search className="size-3.5 shrink-0" /> Search</div>
          <div className="mt-2 px-2 pb-1 text-[11px]" style={muted}>Projects</div>
          {["Livery UI", "Project Lego", "Vencord Rust", "OpenCodex"].map((x) => <div key={x} className="flex items-center gap-2 px-2 py-1.5"><Folder className="size-3.5 shrink-0 opacity-70" /><span className="truncate">{x}</span></div>)}
          <div className="mt-2 px-2 pb-1 text-[11px]" style={muted}>Conversations</div>
          {["Plan the launch", "Theme audit", "Tray icon sizes"].map((x) => <div key={x} className="flex items-center gap-2 px-2 py-1.5"><MessageSquare className="size-3.5 shrink-0 opacity-70" /><span className="truncate">{x}</span></div>)}
          <div className="mt-auto flex items-center gap-2 px-2 py-1.5" style={muted}><Settings className="size-3.5 shrink-0" /> Settings</div>
        </aside>
        <main className="flex min-w-0 flex-1 flex-col items-center justify-end gap-3 overflow-hidden p-4 pb-5">
          <div className="mt-[6%] mb-auto px-4 text-center text-[clamp(13px,2.2vw,19px)] font-medium" style={{ textShadow: t.prefer === "dark" ? "none" : "0 1px 3px rgba(0,0,0,.45)" }}>Welcome back. Where should we pick up?</div>
          <div className="w-[min(560px,86%)] p-3" style={{ ...surfaceStyle(t.composer), borderRadius: Math.min(t.composer.radius, 18) }}>
            <div className="truncate text-[12.5px]" style={muted}>Ask anything, @ to mention, / for actions</div>
            <div className="mt-3 flex items-center gap-2 text-[11.5px]">
              <Plus className="size-3.5" style={muted} /><span style={muted}>Agent · Fast</span>
              <span className="ml-auto grid size-6 place-items-center rounded-full" style={{ background: t.accent, color: t.onAccent, boxShadow: t.glow ? `0 0 10px ${t.accent}` : undefined }}><ArrowUp className="size-3.5" /></span>
            </div>
          </div>
        </main>
      </div>
      {t.scanlines && <div aria-hidden className="pointer-events-none absolute inset-0" style={{ background: "repeating-linear-gradient(0deg,rgba(0,0,0,.25) 0 1px,transparent 1px 3px)" }} />}
      {c.orb && (
        <span aria-hidden className="absolute right-3 bottom-3 grid size-10 place-items-center rounded-full"
          style={{ background: look.skin.glass, boxShadow: `${look.skin.edge}, 0 6px 18px rgba(0,0,0,.3)`, backdropFilter: "blur(14px) saturate(150%)" }}>
          <Mark id={look.mark} size={22} ink={look.skin.ink} hot={look.skin.accent} />
        </span>
      )}
      {children}
    </div>
  )
}

/** Kept for older callers: the current wallpaper and theme, as the live preview. */
export const CurrentWallpaper = LivePreview
