import { api, mediaUrl } from "@/lib/engine"
import { openUrl } from "@tauri-apps/plugin-opener"
import { useEffect, useRef, useState } from "react"
import { Check, FileVideo, FolderSearch, Layers, RefreshCw, Upload, X } from "lucide-react"
import { motion } from "motion/react"
import { Ring } from "loading-dev"
import { toast } from "sonner"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Switch } from "@/components/ui/switch"
import { Label } from "@/components/ui/label"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { File, Folder, Tree } from "@/components/ui/file-tree"
import BoxCarousel from "@/components/fancy/carousel/box-carousel"
import { BUILTIN, type WEItem } from "@/wallart"
import { useStore } from "@/store"
import { validateWallpaper } from "@/lib/upload"
import { cn } from "@/lib/utils"
import { PageHeader, Panel } from "./common"

export function WallpapersView() {
  const s = useStore()
  const WE_ITEMS: WEItem[]=s.we.items.filter((w:any)=>!w.hidden).map((w:any)=>({...w,type:w.kind,lib:w.library || w.folder,src:mediaUrl(`thumb:we:${w.id}`),tags:w.lowRes?['Low resolution']:[]}))
  const STEPS = [
    {t:"Steam libraries",d:(s.we.libraries || []).join(" · ") || "No Steam libraries found"},
    {t:"Wallpaper Engine",d:(s.we.installs || []).join(" · ") || "Not installed"},
    {t:"Read projects",d:`${s.we.stats?.total || 0} wallpapers · ${s.we.stats?.ready || 0} ready · ${s.we.stats?.skipped || 0} skipped`},
    {t:"Build previews and watch for new ones",d:s.we.scanning ? "Scanning…" : `${s.we.scanMs || 0} ms · ${s.settings.watchWorkshop ? 'Watching' : 'Watcher off'}`},
  ]
  const empty: WEItem={id:'empty',title:'No wallpaper selected',type:'scene',res:'—',size:'—',lib:'',src:'',ok:false,tags:[]}

  const [scanning, setScanning] = useState(false)
  const [filter, setFilter] = useState<"all" | "ready" | "video" | "scene" | "skipped">("all")
  const [picked, setPicked] = useState<WEItem>(empty)
  const [drag, setDrag] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const items = WE_ITEMS.filter((w) => filter === "all" || (filter === "ready" ? w.ok : filter === "skipped" ? !w.ok : w.type === filter))
  const featured = [...WE_ITEMS.filter((w) => w.ok).slice(0, 4), ...BUILTIN.slice(0, Math.max(2, 6 - WE_ITEMS.filter(w => w.ok).length))].map((w, i) => ({ id: `f${i}`, type: "image" as const, src: w.src, alt: "title" in w ? w.title : w.name }))

  async function add(f: File) { const u = await validateWallpaper(f); if (u) { s.addUpload(u); s.setWallpaper(`vault:${u.id}`) } }

  return (
    <div className="flex flex-col pb-8">
      <PageHeader eyebrow="Wallpapers" title="Backgrounds that stay sharp.">
        Your Wallpaper Engine library is found and imported on its own. Add 4K or 8K images, or use the built-in art. Everything here also shows up in the corner panel.
      </PageHeader>
      <div className="grid grid-cols-12 items-center gap-6 px-8 pb-6">
        <div className="col-span-5 grid place-items-center py-6">
          <BoxCarousel items={featured} width={360} height={210} direction="left" autoPlay={s.motion} autoPlayInterval={2600} perspective={900} className="rounded-xl" />
        </div>
        <div className="col-span-7 grid grid-cols-3 gap-3">
          {[["Wallpaper Engine", `${WE_ITEMS.filter((w) => w.ok).length} ready`, Layers], ["Your uploads", `${s.uploads.length} added`, Upload], ["Built-in", `${BUILTIN.length} pieces`, FileVideo]].map(([t, v, I]) => {
            const Icon = I as typeof Layers
            return <div key={t as string} className="glass-flat flex flex-col gap-3 rounded-2xl p-4"><Icon className="size-5 text-[#F5D30A]" /><span className="text-[22px] font-semibold">{v as string}</span><span className="text-[12px] text-white/55">{t as string}</span></div>
          })}
        </div>
      </div>

      <Tabs defaultValue="we" className="px-8">
        <TabsList><TabsTrigger value="we">Wallpaper Engine</TabsTrigger><TabsTrigger value="mine">Uploads</TabsTrigger><TabsTrigger value="builtin">Built-in</TabsTrigger></TabsList>

        <TabsContent value="we" className="mt-4 flex flex-col gap-4">
          {s.we.staleNotice && <p role="status" className="rounded-xl border border-yellow-500/30 p-4 text-sm">{s.we.staleNotice}</p>}
          {WE_ITEMS.length === 0 && <div className="glass-flat rounded-xl p-6 text-sm"><p>{s.we.emptyNotice || 'No Wallpaper Engine library found. Install Wallpaper Engine or add your own uploads below.'}</p><Button variant="outline" className="mt-3" onClick={()=>void openUrl('steam://url/SteamWorkshopPage/431960')}>Open Steam Workshop</Button></div>}
          <label className="flex items-center gap-3 text-sm"><Switch checked={!!s.settings.showLowRes} onCheckedChange={showLowRes=>s.patch({settings:{showLowRes}})} />Show low-res wallpapers</label>
          <div className="grid grid-cols-12 gap-4">
            <Panel className="col-span-5" title="Auto-import" action={<Button size="sm" variant="outline" className="rounded-lg" onClick={async () => { setScanning(true); try { await api("/api/we/scan","POST",{}); await s.refresh() } catch(e) { toast.error((e as Error).message) } finally { setScanning(false) } }} disabled={scanning}><RefreshCw className={cn(scanning && "animate-spin")} /> Rescan</Button>}>
              {scanning && <p role="status">Scanning your library…</p>}
              {<ol className="flex flex-col gap-1">{STEPS.map((st) => <li key={st.t} className="flex items-start gap-3 px-2 py-2"><Check className="mt-0.5 size-4 shrink-0 text-[#F5D30A]" /><span className="flex flex-col"><span className="text-[13px] font-medium">{st.t}</span><span className="font-mono text-[11px] text-white/50">{st.d}</span></span></li>)}</ol>}
              <div className="flex items-center justify-between border-t border-white/10 pt-3"><Label htmlFor="watch" className="text-[13px]">Import new subscriptions automatically</Label><Switch id="watch" checked={!!s.settings.watchWorkshop} onCheckedChange={(watchWorkshop)=>s.patch({settings:{watchWorkshop}})} /></div>
            </Panel>
            <Panel className="col-span-7" title="Library on disk">
              <Tree className="max-h-[320px] overflow-auto" initialSelectedId={picked.id} initialExpandedItems={["steam", "lib-d", "ws"]} indicator>
                <Folder element="Steam libraries" value="steam">
                  <Folder element={(s.we.workshopDirs || []).join(" · ") || "No workshop folders"} value="lib-d">
                    <Folder element="Workshop" value="ws">
                      {WE_ITEMS.map((w) => (
                        <File key={w.id} value={w.id} handleSelect={() => setPicked(w)} fileIcon={w.ok ? <Check className="size-3.5 text-[#F5D30A]" /> : <X className="size-3.5 text-white/40" />}>
                          <p className={cn(!w.ok && "text-white/45")}>{w.id} · {w.title}</p>
                        </File>
                      ))}
                    </Folder>
                  </Folder>
                </Folder>
              </Tree>
              <div className="flex items-center gap-3 rounded-xl border border-white/10 p-3">
                <img src={picked.src || BUILTIN[0].src} alt="" className="h-14 w-24 rounded-lg object-cover" />
                <div className="flex min-w-0 flex-col"><span className="text-[14px] font-medium">{picked.title}</span><span className="font-mono text-[11px] text-white/50">{picked.type} · {picked.res} · {picked.size} · {picked.lib}</span></div>
                {picked.ok ? <Button size="sm" className="ml-auto rounded-lg" onClick={() => { s.setWallpaper(`img:${picked.src}`); toast.success(`“${picked.title}” is now your background`) }}>Use</Button> : <Badge variant="outline" className="ml-auto">Skipped</Badge>}
              </div>
              {!picked.ok && <p className="rounded-xl border border-[#F5D30A]/40 bg-[#F5D30A]/10 p-3 text-[12px] text-[#F5D30A]">{picked.why}</p>}
            </Panel>
          </div>
          <div className="flex items-center justify-between">
            <ToggleGroup type="single" size="sm" variant="outline" value={filter} onValueChange={(v) => v && setFilter(v as typeof filter)}>
              <ToggleGroupItem value="all">All {WE_ITEMS.length}</ToggleGroupItem><ToggleGroupItem value="ready">Ready</ToggleGroupItem><ToggleGroupItem value="video">Video</ToggleGroupItem><ToggleGroupItem value="scene">Scene</ToggleGroupItem><ToggleGroupItem value="skipped">Skipped</ToggleGroupItem>
            </ToggleGroup>
            <span className="text-[12px] text-white/45"><FolderSearch className="mr-1 inline size-3.5" />Scenes play from their extracted media; web and app wallpapers stay in Wallpaper Engine.</span>
          </div>
          <motion.div layout className="grid grid-cols-4 gap-3">
            {items.map((w, i) => (
              <motion.button layout key={w.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0, transition: { delay: i * 0.03 } }} disabled={!w.ok}
                onClick={() => { setPicked(w); if (w.ok) s.setWallpaper(`we:${w.id}`) }}
                className={cn("group relative h-[130px] overflow-hidden rounded-2xl border text-left", s.wallpaper === `we:${w.id}` ? "border-[#F5D30A]" : "border-white/10 hover:border-white/35", !w.ok && "cursor-not-allowed")}>
                <img src={w.src} alt="" className={cn("absolute inset-0 size-full object-cover transition duration-700 group-hover:scale-110", !w.ok && "opacity-35 grayscale")} />
                <div className="absolute inset-x-0 bottom-0 flex items-end justify-between bg-gradient-to-t from-black/85 to-transparent p-3 pt-8">
                  <span className="flex flex-col"><span className="text-[13px] font-medium text-white">{w.title}</span><span className="font-mono text-[10px] text-white/55">{w.type} · {w.res}</span></span>
                  {!w.ok && <Badge variant="outline" className="bg-black/50 text-[10px]">Skipped</Badge>}
                </div>
              </motion.button>
            ))}
          </motion.div>
        </TabsContent>

        <TabsContent value="mine" className="mt-4">
          <div onDragOver={(e) => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files[0]; if (f) add(f) }}
            className={cn("flex h-[200px] flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed transition", drag ? "border-[#F5D30A] bg-[#F5D30A]/5" : "border-white/15")}>
            <Upload className="size-7 text-white/60" />
            <p className="text-[15px] font-medium">Drop an image or video</p>
            <p className="text-[12px] text-white/50">At least 2560×1440 · landscape 16:10 to 32:9 · up to 512 MB · 4K and 8K welcome</p>
            <Button variant="outline" className="rounded-xl" onClick={() => input.current?.click()}>Choose file</Button>
            <input ref={input} type="file" accept="image/*,video/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) add(f) }} />
          </div>
          <div className="mt-4 grid grid-cols-4 gap-3">
            {s.uploads.length === 0 && <p className="col-span-4 text-center text-[13px] text-white/45">Nothing yet. Anything you add appears here and in the corner panel.</p>}
            {s.uploads.map((u) => (
              <button key={u.id} onClick={() => s.setWallpaper(`vault:${u.id}`)} className={cn("relative h-[130px] overflow-hidden rounded-2xl border", s.wallpaper === `vault:${u.id}` ? "border-[#F5D30A]" : "border-white/10")}>
                <img src={u.url} alt="" className="absolute inset-0 size-full object-cover" />
                <span className="absolute inset-x-0 bottom-0 bg-black/60 p-2 text-left text-[12px]">{u.name} · {u.w}×{u.h}</span>
              </button>
            ))}
          </div>
        </TabsContent>

        <TabsContent value="builtin" className="mt-4 grid grid-cols-3 gap-3">
          {BUILTIN.map((b) => (
            <button key={b.id} onClick={() => s.setWallpaper(`builtin:${b.id}`)} className={cn("group relative h-[150px] overflow-hidden rounded-2xl border", s.wallpaper === `builtin:${b.id}` ? "border-[#F5D30A]" : "border-white/10")}>
              <img src={b.src} alt="" className="absolute inset-0 size-full object-cover transition duration-700 group-hover:scale-110" />
              <span className="glass absolute inset-x-3 bottom-3 rounded-xl px-3 py-2 text-left text-[13px]">{b.name}</span>
            </button>
          ))}
          {(["horizon", "dunes", "waves"] as const).map((p) => (
            <button key={p} onClick={() => s.setWallpaper(`dither:${p}`)} className={cn("relative h-[150px] overflow-hidden rounded-2xl border bg-black", s.wallpaper === `dither:${p}` ? "border-[#F5D30A]" : "border-white/10")}>
              <span className="absolute inset-0 grid place-items-center font-mono text-[11px] text-white/50">live dither · {p}</span>
              <span className="glass absolute inset-x-3 bottom-3 rounded-xl px-3 py-2 text-left text-[13px] capitalize">Dither {p}</span>
            </button>
          ))}
        </TabsContent>
      </Tabs>
    </div>
  )
}
