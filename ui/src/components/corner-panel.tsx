import { mediaUrl } from "@/lib/engine"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { AnimatePresence, motion } from "motion/react"
import { EyeOff, Focus, Image as ImageIcon, LayoutPanelLeft, Maximize2, MessageSquareDashed, Palette, Search, SlidersHorizontal, Sparkles, Sun, Upload as UploadIcon, Wand2, X, AppWindow, ScanLine, Grip } from "lucide-react"
import { Switch } from "@/components/ui/switch"
import { Slider } from "@/components/ui/slider"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useGenie } from "@/components/genie"
import { ThemeTile } from "@/components/theme-tile"
import { Logo, NAMES } from "@/brand"
import { BrandLogo } from "@/logos"
import { CATEGORIES, FONTS, THEMES, type Category, type FontId } from "@/themes"
import { BUILTIN, type WEItem } from "@/wallart"
import { useStore, type Tweaks } from "@/store"
import { validateWallpaper } from "@/lib/upload"
import { cn } from "@/lib/utils"

type Tab = "themes" | "backgrounds" | "tweaks" | "apps"
const TABS: { id: Tab; label: string; icon: typeof Palette }[] = [
  { id: "themes", label: "Themes", icon: Palette },
  { id: "backgrounds", label: "Backgrounds", icon: ImageIcon },
  { id: "tweaks", label: "Tweaks", icon: SlidersHorizontal },
  { id: "apps", label: "Apps", icon: AppWindow },
]
const ACCENTS = ["theme", "#F5D30A", "#ffffff", "#ff2a6d", "#00e6a7", "#18c8ff", "#bd93f9", "#ff9100"]

function Chip({ on, onClick, icon: Icon, children }: { on: boolean; onClick: () => void; icon: typeof Palette; children: string }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on}
      className={cn("flex h-[52px] flex-col items-start justify-center gap-1 rounded-xl border px-2.5 text-left text-[11px] transition",
        on ? "border-[#F5D30A]/70 bg-[#F5D30A]/12 text-white" : "border-white/10 bg-white/[0.03] text-white/65 hover:border-white/25")}>
      <Icon className={cn("size-3.5", on ? "text-[#F5D30A]" : "text-white/50")} />{children}
    </button>
  )
}

function Thumb({ src, label, on, onClick, badge }: { src: string; label: string; on: boolean; onClick: () => void; badge?: string }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} aria-pressed={on}
      className={cn("group relative h-[62px] overflow-hidden rounded-lg border transition", on ? "border-[#F5D30A]" : "border-white/10 hover:border-white/40")}>
      <img src={src} alt="" className="size-full object-cover transition duration-500 group-hover:scale-110" />
      <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/80 to-transparent px-1.5 pt-3 pb-1 text-left text-[9.5px] text-white">{label}</span>
      {badge && <span className="absolute top-1 left-1 rounded bg-black/70 px-1 font-mono text-[8px] text-[#F5D30A]">{badge}</span>}
    </button>
  )
}

function PanelBody({ appId, onClose }: { appId: string; onClose: () => void }) {
  const s = useStore()
  const [tab, setTab] = useState<Tab>("themes")
  const [cat, setCat] = useState<"All" | Category>("All")
  const [q, setQ] = useState("")
  const file = useRef<HTMLInputElement>(null)
  const app = s.apps.find((a) => a.id === appId) || {id:appId,name:appId,surfaces:0}
  const WE_ITEMS: WEItem[]=s.we.items.filter((w:any)=>w.ok&&!w.hidden).map((w:any)=>({...w,type:w.kind,src:mediaUrl(`thumb:we:${w.id}`)}))
  const name = NAMES.find((n) => n.id === s.nameId)!.name
  const list = useMemo(() => THEMES.filter((t) => (cat === "All" || t.cat === cat) && t.name.toLowerCase().includes(q.toLowerCase())), [cat, q])
  const tw = <K extends keyof Tweaks>(k: K, v: Tweaks[K]) => s.setTweak(k, v)

  return (
    <div className="flex h-full flex-col text-white">
      {/* header */}
      <div className="flex items-center gap-3 px-4 pt-4">
        <BrandLogo id={app.id} size={18} tile />
        <div className="flex min-w-0 flex-col">
          <span className="text-[14px] font-semibold">{app.name}</span>
          <span className="truncate text-[11px] text-white/50">{s.theme.name} · {app.surfaces || "—"} surfaces</span>
        </div>
        <label className="ml-auto flex items-center gap-2 text-[11px] text-white/60"><Sparkles className="size-3 text-[#F5D30A]" />Smart<Switch checked={s.smart} onCheckedChange={s.setSmart} aria-label="Smart Mode" /></label>
        <button type="button" aria-label="Close panel" onClick={onClose} className="grid size-7 place-items-center rounded-lg text-white/55 hover:bg-white/10 hover:text-white"><X className="size-4" /></button>
      </div>

      {/* tabs */}
      <div className="mx-4 mt-3 grid grid-cols-4 rounded-xl bg-white/[0.05] p-1">
        {TABS.map((t) => (
          <button key={t.id} type="button" onClick={() => setTab(t.id)} className="relative flex h-8 items-center justify-center gap-1.5 text-[11px] font-medium">
            {tab === t.id && <motion.span layoutId="panel-tab" className="absolute inset-0 rounded-lg bg-white" transition={{ type: "spring", stiffness: 500, damping: 38 }} />}
            <t.icon className={cn("relative size-3.5", tab === t.id ? "text-black" : "text-white/55")} />
            <span className={cn("relative", tab === t.id ? "text-black" : "text-white/70")}>{t.label}</span>
          </button>
        ))}
      </div>

      {/* body */}
      <div className="relative mt-3 min-h-0 flex-1 overflow-y-auto px-4 pb-3">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={tab} initial={{ opacity: 0, y: 8, filter: "blur(6px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} exit={{ opacity: 0, y: -6, filter: "blur(6px)" }} transition={{ duration: 0.22 }}>
            {tab === "themes" && (
              <div className="flex flex-col gap-3">
                <label className="flex h-9 items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 text-[12px]">
                  <Search className="size-3.5 text-white/45" />
                  <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${THEMES.length} themes`} className="flex-1 bg-transparent outline-none placeholder:text-white/40" />
                </label>
                <div className="flex gap-1.5 overflow-x-auto">
                  {(["All", ...CATEGORIES] as const).map((c) => (
                    <button key={c} type="button" onClick={() => setCat(c)} className={cn("h-7 shrink-0 rounded-full border px-3 text-[11px] transition", cat === c ? "border-white bg-white text-black" : "border-white/12 text-white/65 hover:border-white/30")}>{c}</button>
                  ))}
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {list.map((t) => <ThemeTile key={t.id} t={t} size="sm" tilt={false} active={s.themeId === t.id} onPick={() => s.setTheme(t.id)} />)}
                </div>
              </div>
            )}

            {tab === "backgrounds" && (
              <div className="flex flex-col gap-4">
                <div className="flex items-center gap-3 text-[12px]"><span className="w-10 text-white/60">Dim</span><Slider value={[s.dim]} max={80} onValueChange={(v) => s.setDim(v[0])} aria-label="Wallpaper dim" /></div>
                <section className="flex flex-col gap-2">
                  <div className="flex items-center justify-between text-[11px]"><span className="font-medium text-white/80">Wallpaper Engine</span><span className="text-white/45">{s.weImported ? `${WE_ITEMS.filter((w) => w.ok).length} imported · auto-sync on` : "Not imported"}</span></div>
                  <div className="grid grid-cols-3 gap-2">
                    {WE_ITEMS.filter((w) => w.ok).map((w) => <Thumb key={w.id} src={w.src} label={w.title} badge={w.res.split("×")[0] === "7680" ? "8K" : w.res.startsWith("5120") ? "5K" : w.res.startsWith("3840") ? "4K" : w.type === "scene" ? "SCENE" : "1440p"} on={s.wallpaper === `we:${w.id}`} onClick={() => s.setWallpaper(`we:${w.id}`)} />)}
                  </div>
                </section>
                <section className="flex flex-col gap-2">
                  <div className="flex items-center justify-between text-[11px]"><span className="font-medium text-white/80">Your uploads</span><span className="text-white/45">min 2560×1440</span></div>
                  <div className="grid grid-cols-3 gap-2">
                    <button type="button" onClick={() => file.current?.click()} className="flex h-[62px] flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-white/25 text-[10px] text-white/60 hover:border-[#F5D30A] hover:text-[#F5D30A]"><UploadIcon className="size-4" />Upload</button>
                    {s.uploads.map((u) => <Thumb key={u.id} src={u.url} label={u.name} badge={`${u.w}p`.replace(/^(\d+)p$/, (_, w) => (Number(w) >= 7680 ? "8K" : Number(w) >= 3840 ? "4K" : "QHD"))} on={s.wallpaper === `vault:${u.id}`} onClick={() => s.setWallpaper(`vault:${u.id}`)} />)}
                  </div>
                  <input ref={file} type="file" accept="image/*" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return; const u = await validateWallpaper(f); if (u) { s.addUpload(u); s.setWallpaper(`vault:${u.id}`) } }} />
                </section>
                <section className="flex flex-col gap-2">
                  <span className="text-[11px] font-medium text-white/80">Built-in</span>
                  <div className="grid grid-cols-3 gap-2">
                    <button type="button" onClick={() => s.setWallpaper("theme")} className={cn("relative h-[62px] overflow-hidden rounded-lg border text-[10px]", s.wallpaper === "theme" ? "border-[#F5D30A]" : "border-white/10")} style={{ background: s.theme.wall }}><span className="absolute inset-x-0 bottom-0 bg-black/60 py-1">Theme default</span></button>
                    {BUILTIN.map((b) => <Thumb key={b.id} src={b.src} label={b.name} on={s.wallpaper === `builtin:${b.id}`} onClick={() => s.setWallpaper(`builtin:${b.id}`)} />)}
                  </div>
                </section>
              </div>
            )}

            {tab === "tweaks" && (
              <div className="flex flex-col gap-4">
                <div className="grid grid-cols-3 gap-2">
                  <Chip icon={Focus} on={s.tweaks.zen} onClick={() => tw("zen", !s.tweaks.zen)}>Zen focus</Chip>
                  <Chip icon={LayoutPanelLeft} on={s.tweaks.sidebar !== "show"} onClick={() => tw("sidebar", s.tweaks.sidebar === "show" ? "auto" : "show")}>Slim sidebar</Chip>
                  <Chip icon={Maximize2} on={s.tweaks.chatWidth === "wide"} onClick={() => tw("chatWidth", s.tweaks.chatWidth === "wide" ? "normal" : "wide")}>Wide chat</Chip>
                  <Chip icon={MessageSquareDashed} on={s.tweaks.composer === "floating"} onClick={() => tw("composer", s.tweaks.composer === "floating" ? "docked" : "floating")}>Float input</Chip>
                  <Chip icon={EyeOff} on={s.tweaks.hideUpgrade} onClick={() => tw("hideUpgrade", !s.tweaks.hideUpgrade)}>Hide upsells</Chip>
                  <Chip icon={Grip} on={s.tweaks.density === "compact"} onClick={() => tw("density", s.tweaks.density === "compact" ? "comfortable" : "compact")}>Compact</Chip>
                  <Chip icon={Wand2} on={s.tweaks.grain} onClick={() => tw("grain", !s.tweaks.grain)}>Film grain</Chip>
                  <Chip icon={ScanLine} on={s.tweaks.scanlines} onClick={() => tw("scanlines", !s.tweaks.scanlines)}>Scanlines</Chip>
                  <Chip icon={Sun} on={s.tweaks.glow} onClick={() => tw("glow", !s.tweaks.glow)}>Glow</Chip>
                </div>
                <div className="flex flex-col gap-2">
                  <span className="text-[11px] text-white/60">Accent</span>
                  <div className="flex gap-2">
                    {ACCENTS.map((c) => (
                      <button key={c} type="button" aria-label={c === "theme" ? "Theme accent" : c} onClick={() => tw("accent", c)}
                        className={cn("size-7 rounded-full border transition", s.tweaks.accent === c ? "scale-110 border-white ring-2 ring-white/30" : "border-white/20")}
                        style={{ background: c === "theme" ? `conic-gradient(${s.theme.accent} 0 50%, transparent 50%)` : c }} />
                    ))}
                  </div>
                </div>
                <div className="flex items-center gap-3 text-[12px]">
                  <span className="w-10 text-white/60">Font</span>
                  <Select value={s.tweaks.font} onValueChange={(v) => tw("font", v as "theme" | FontId)}>
                    <SelectTrigger size="sm" className="flex-1"><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="theme">Theme font</SelectItem>{(Object.keys(FONTS) as FontId[]).map((f) => <SelectItem key={f} value={f} style={{ fontFamily: FONTS[f].css }}>{FONTS[f].label}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div className="flex items-center gap-3 text-[12px]"><span className="w-10 text-white/60">Glass</span><Slider value={[s.glass]} max={95} onValueChange={(v) => s.setGlass(v[0])} aria-label="Glass" /></div>
                <div className="flex items-center gap-3 text-[12px]"><span className="w-10 text-white/60">Blur</span><Slider value={[s.blur]} max={36} onValueChange={(v) => s.setBlur(v[0])} aria-label="Blur" /></div>
              </div>
            )}

            {tab === "apps" && (
              <div className="flex flex-col gap-1.5">
                {s.apps.map((a) => (
                  <div key={a.id} className="flex items-center gap-3 rounded-xl px-2 py-1.5 hover:bg-white/5">
                    <BrandLogo id={a.id} size={16} tile dim={a.status === "paused" || a.status === "not-running"} />
                    <div className="flex min-w-0 flex-col"><span className="text-[12px] font-medium">{a.name}</span><span className="truncate text-[10px] text-white/45">{a.status === "styled" ? `${a.surfaces} surfaces` : a.status}</span></div>
                    <Switch className="ml-auto" checked={a.status !== "paused"} aria-label={`Style ${a.name}`} onCheckedChange={(on) => s.setApps(s.apps.map((x) => (x.id === a.id ? { ...x, status: on ? (x.surfaces ? "styled" : "not-running") : "paused" } : x)))} />
                  </div>
                ))}
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      {/* footer: product name, centred */}
      <div className="flex items-center justify-center gap-2 border-t border-white/10 py-2.5">
        <Logo id={s.logoId} size={14} animated={s.motion} />
        <span className="text-[12px] font-semibold tracking-[0.02em]">{name}</span>
        <span className="font-mono text-[10px] text-white/35">v2.0</span>
      </div>
    </div>
  )
}

/** Orb + panel + genie. Drop inside any positioned container. */
export function CornerPanel({ appId = "chatgpt", defaultOpen = false }: { appId?: string; defaultOpen?: boolean }) {
  const s = useStore()
  const [open, setOpen] = useState(defaultOpen)
  const [busy, setBusy] = useState(false)
  const wrap = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const orb = useRef<HTMLButtonElement>(null)
  const { canvasRef, snapshot, play, invalidate } = useGenie()
  const key = `${s.themeId}|${s.wallpaper}|${s.glass}|${s.blur}|${s.tweaks.accent}|${s.uploads.length}|${s.smart}|${s.nameId}`
  useEffect(() => invalidate(), [key, invalidate])

  const geometry = () => {
    const c = wrap.current!.getBoundingClientRect(), p = panel.current!.getBoundingClientRect(), o = orb.current!.getBoundingClientRect()
    return { panel: { x: p.left - c.left, y: p.top - c.top, w: p.width, h: p.height }, target: { x: o.left + o.width / 2 - c.left, y: o.top + o.height / 2 - c.top } }
  }
  const prefetch = useCallback(() => { if (!open && panel.current) snapshot(panel.current, key).catch(() => {}) }, [open, snapshot, key])

  async function toggle() {
    if (busy) return
    if (!s.motion) { setOpen(!open); return }
    setBusy(true)
    try {
      const image = await snapshot(panel.current!, open ? `${key}|live${Date.now()}` : key)
      const g = geometry()
      if (open) await play({ image, ...g, open: false, onFirstFrame: () => setOpen(false) })
      else await play({ image, ...g, open: true, onBeforeHide: () => setOpen(true) })
    } catch {
      setOpen(!open)
    } finally { setBusy(false) }
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && open) toggle() }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  })

  return (
    <div ref={wrap} className="pointer-events-none absolute inset-0 z-20">
      <canvas ref={canvasRef} className="pointer-events-none absolute inset-0 z-30 size-full opacity-0" aria-hidden />
      <div className={cn("absolute right-4 bottom-[80px] h-[560px] w-[392px]", open ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0")} aria-hidden={!open}>
        <div ref={panel} className="h-full overflow-hidden rounded-[24px] border border-white/15 bg-[#0c0c0c]/80 shadow-[0_40px_100px_rgba(0,0,0,.6)] backdrop-blur-2xl">
          <PanelBody appId={appId} onClose={toggle} />
        </div>
      </div>
      <motion.button ref={orb} type="button" aria-label="Open theme panel" aria-expanded={open} onPointerEnter={prefetch} onClick={toggle}
        whileHover={{ scale: 1.08 }} whileTap={{ scale: 0.92 }}
        className="pointer-events-auto absolute right-5 bottom-5 z-40 grid size-[50px] place-items-center rounded-full border border-white/25 bg-black/55 shadow-[0_10px_30px_rgba(0,0,0,.5)] backdrop-blur-xl">
        <span className={cn("absolute inset-[-5px] rounded-full border transition-all duration-500", open ? "border-[#F5D30A]/70 shadow-[0_0_24px_rgba(245,211,10,.45)]" : "border-transparent")} />
        <Logo id={s.logoId} size={26} animated={s.motion} />
      </motion.button>
    </div>
  )
}

