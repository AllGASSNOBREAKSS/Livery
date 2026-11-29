import { useRef, useState, type ReactNode } from "react"
import { openUrl } from "@tauri-apps/plugin-opener"
import { Check, RefreshCw, Upload } from "lucide-react"
import { toast } from "sonner"
import { api } from "@/lib/engine"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { Label } from "@/components/ui/label"
import { Slider } from "@/components/ui/slider"
import { useStore, type Background } from "@/store"
import { UPLOAD_RULES, validateWallpaper } from "@/lib/upload"
import { cn } from "@/lib/utils"
import { PageHeader, Panel } from "./common"
import { CurrentWallpaper, Thumb } from "./preview"

function Range({ id, label, value, unit, max, onChange }: { id: string; label: string; value: number; unit: string; max: number; onChange: (n: number) => void }) {
  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-center justify-between text-[13px]"><Label htmlFor={id}>{label}</Label><span className="font-mono text-[12px] text-white/60 tabular-nums">{value}{unit}</span></div>
      <Slider id={id} aria-label={label} value={[value]} min={0} max={max} step={1} onValueChange={(v) => onChange(v[0])} />
    </div>
  )
}

function Tile({ bg, active, onPick }: { bg: Background; active: boolean; onPick: () => void }) {
  return (
    <button type="button" onClick={onPick} aria-pressed={active} aria-label={bg.label} title={bg.label}
      className={cn("group relative h-[120px] overflow-hidden rounded-2xl border bg-black text-left", active ? "border-[#F5D30A]" : "border-white/10 hover:border-white/35")}>
      <Thumb bg={bg} className="transition duration-700 group-hover:scale-105" />
      {bg.badge && <span className="absolute top-2 left-2 rounded-full bg-black/65 px-2 py-0.5 text-[10px] font-medium text-white/85 backdrop-blur">{bg.badge}</span>}
      {active && <span className="absolute top-2 right-2 grid size-5 place-items-center rounded-full bg-[#F5D30A] text-black"><Check className="size-3" /></span>}
      <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/85 to-transparent px-3 pt-6 pb-2 text-[12px] font-medium text-white">{bg.label}</span>
    </button>
  )
}

function Section({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-end justify-between gap-4">
        <h2 className="text-[15px] font-semibold">{title}</h2>
        {note}
      </div>
      <div className="grid grid-cols-4 gap-3">{children}</div>
    </section>
  )
}

export function WallpapersView() {
  const s = useStore()
  const c = s.config
  const [scanning, setScanning] = useState(false)
  const [drag, setDrag] = useState(false)
  const [uploading, setUploading] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const group = (g: Background["group"]) => s.backgrounds.filter((b) => b.group === g)
  const we = group("we"), mine = group("upload"), builtin = group("builtin")
  const current = s.backgrounds.find((b) => b.id === c.wallpaper)

  async function add(f: File) {
    setUploading(true)
    try { const u = await validateWallpaper(f); if (u) { await s.refresh(); s.pickBackground(`vault:${u.id}`) } }
    finally { setUploading(false) }
  }
  async function rescan() {
    setScanning(true)
    try { await api("/api/we/scan", "POST", {}); await s.refresh() }
    catch (e) { toast.error((e as Error).message) }
    finally { setScanning(false) }
  }

  return (
    <div className="flex flex-col pb-8">
      <PageHeader eyebrow="Wallpapers" title="Pick a background.">
        Click any picture to use it behind your AI apps.
      </PageHeader>

      <div className="flex flex-col gap-8 px-8">
        <Panel className="overflow-hidden p-0">
          <CurrentWallpaper className="h-[320px]" />
          <div className="grid grid-cols-12 items-center gap-6 border-t border-white/10 px-5 py-4">
            <div className="col-span-4 flex flex-col gap-3">
              <div className="flex min-w-0 flex-col">
                <span className="text-[15px] font-semibold">{s.theme.name}</span>
                <span className="truncate text-[12px] text-white/55">{c.backdrop && current ? current.label : `${s.theme.name} art`}</span>
              </div>
              <div className="flex items-center gap-2">
                <Switch id="backdrop" checked={c.backdrop} onCheckedChange={(backdrop) => s.patch({ backdrop })} />
                <Label htmlFor="backdrop" className="text-[13px]">Wallpaper backdrop</Label>
              </div>
            </div>
            <div className={cn("col-span-8 grid grid-cols-3 gap-5", !c.backdrop && "pointer-events-none opacity-40")}>
              <Range id="opacity" label="Opacity" value={c.opacity} unit="%" max={100} onChange={(opacity) => s.patch({ opacity })} />
              <Range id="blur" label="Blur" value={c.blur} unit="px" max={40} onChange={(blur) => s.patch({ blur })} />
              <Range id="dim" label="Dim" value={c.dim} unit="%" max={80} onChange={(dim) => s.patch({ dim })} />
            </div>
          </div>
        </Panel>

        <Section title="Wallpaper Engine"
          note={<Button size="sm" variant="outline" className="rounded-lg" onClick={rescan} disabled={scanning}><RefreshCw className={cn(scanning && "animate-spin")} /> Look again</Button>}>
          {we.length === 0 && (
            <div className="col-span-4 glass-flat rounded-2xl p-6 text-[13px] text-white/65">
              <p>{s.we.scanning || scanning ? "Looking for your Wallpaper Engine library…" : s.we.emptyNotice || "No Wallpaper Engine library found. Your Wallpaper Engine wallpapers show up here on their own."}</p>
              {!s.we.scanning && !scanning && <Button variant="outline" className="mt-3 rounded-xl" onClick={() => void openUrl("steam://url/SteamWorkshopPage/431960").catch(() => {})}>Open Steam Workshop</Button>}
            </div>
          )}
          {we.map((b) => <Tile key={b.id} bg={b} active={c.backdrop && c.wallpaper === b.id} onPick={() => s.pickBackground(b.id)} />)}
        </Section>

        <Section title="My images" note={<span className="text-[12px] text-white/50">{UPLOAD_RULES}</span>}>
          <button type="button" aria-label="Upload" disabled={uploading} onClick={() => input.current?.click()}
            onDragOver={(e) => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)}
            onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files[0]; if (f) void add(f) }}
            className={cn("flex h-[120px] flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed text-[13px] transition", drag ? "border-[#F5D30A] bg-[#F5D30A]/5" : "border-white/15 hover:border-white/35")}>
            <Upload className="size-5 text-white/60" />
            <span className="font-medium">{uploading ? "Adding…" : "Upload"}</span>
            <span className="text-[11px] text-white/45">or drop a file here</span>
          </button>
          <input ref={input} type="file" accept="image/*,video/*" className="hidden" data-testid="upload-input" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void add(f) }} />
          {mine.map((b) => <Tile key={b.id} bg={b} active={c.backdrop && c.wallpaper === b.id} onPick={() => s.pickBackground(b.id)} />)}
        </Section>

        <Section title="Built-in">
          {builtin.map((b) => <Tile key={b.id} bg={b} active={c.backdrop && c.wallpaper === b.id} onPick={() => s.pickBackground(b.id)} />)}
        </Section>
      </div>
    </div>
  )
}
