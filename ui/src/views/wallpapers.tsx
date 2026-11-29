import { memo, useCallback, useEffect, useRef, useState, type ReactNode } from "react"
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
import { LivePreview, Thumb } from "./preview"

function Range({ id, label, value, unit, max, onChange }: { id: string; label: string; value: number; unit: string; max: number; onChange: (n: number) => void }) {
  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-center justify-between text-[13px]"><Label htmlFor={id}>{label}</Label><span className="font-mono text-[12px] text-dim tabular-nums">{value}{unit}</span></div>
      <Slider id={id} aria-label={label} value={[value]} min={0} max={max} step={1} onValueChange={(v) => onChange(v[0])} />
    </div>
  )
}

/** One wallpaper. Memoised and skipped by layout when off screen (`lv-tile`), so a library of hundreds stays fast. */
const Tile = memo(function Tile({ bg, active, onPick }: { bg: Background; active: boolean; onPick: (id: string) => void }) {
  return (
    <button type="button" onClick={() => onPick(bg.id)} aria-pressed={active} aria-label={bg.label} title={bg.label}
      className={cn("lv-tile group relative h-[120px] overflow-hidden rounded-[var(--lv-radius)] bg-black text-left ring-1", active ? "ring-2 ring-hot" : "ring-line hover:ring-dim")}>
      <Thumb bg={bg} className="transition-transform duration-700 group-hover:scale-105 motion-reduce:transition-none" />
      {bg.badge && <span className="absolute top-2 left-2 rounded-full bg-black/70 px-2 py-0.5 text-[10px] font-medium text-white/90">{bg.badge}</span>}
      {active && <span className="absolute top-2 right-2 grid size-5 place-items-center rounded-full bg-hot text-on-hot"><Check className="size-3" /></span>}
      <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/85 to-transparent px-3 pt-6 pb-2 text-[12px] font-medium text-white">{bg.label}</span>
    </button>
  )
})

function Section({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4 rounded-[var(--lv-radius)] bg-surface p-5 ring-1 ring-line">
      <div className="flex min-h-8 items-center justify-between gap-4">
        <h2 className="text-[15px] font-semibold">{title}</h2>
        {note}
      </div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-3">{children}</div>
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
  // A stable pick handler, so the memoised tiles do not all re-render when a slider moves.
  const pickRef = useRef(s.pickBackground)
  useEffect(() => { pickRef.current = s.pickBackground })
  const pick = useCallback((id: string) => pickRef.current(id), [])
  const activeId = c.backdrop ? c.wallpaper : ""
  const skipped = Number(s.we?.stats?.skipped) || 0

  async function add(f: File) {
    setUploading(true)
    try { const u = await validateWallpaper(f); if (u) { await s.refresh(); s.pickBackground(`vault:${u.id}`) } }
    finally { setUploading(false) }
  }
  async function rescan() {
    setScanning(true)
    try { await api("/api/we/scan", "POST", {}); await s.refresh() }
    catch (e) { toast.error(`Could not look for wallpapers: ${(e as Error).message}. Try again in a moment.`) }
    finally { setScanning(false) }
  }

  return (
    <>
      <PageHeader title="Wallpapers"
        right={<Button className="h-9 rounded-[6px] px-4 font-semibold" disabled={uploading} onClick={() => input.current?.click()}><Upload /> {uploading ? "Adding…" : "Upload a wallpaper"}</Button>}>
        Click any picture to use it behind your AI apps.
      </PageHeader>

      <div className="flex flex-col gap-4">
        <Panel flush className="overflow-hidden">
          <LivePreview className="h-[300px]" />
          <div className="grid grid-cols-1 items-center gap-6 px-5 pb-4 @3xl:grid-cols-12">
            <div className="flex flex-col gap-3 @3xl:col-span-4">
              <div className="flex min-w-0 flex-col">
                <span className="text-[15px] font-semibold">{s.theme.name}</span>
                <span className="truncate text-[12px] text-dim">{c.backdrop && current ? current.label : `${s.theme.name} art`}</span>
              </div>
              <div className="flex items-center gap-2">
                <Switch id="backdrop" checked={c.backdrop} onCheckedChange={(backdrop) => s.patch({ backdrop })} />
                <Label htmlFor="backdrop" className="text-[13px]">Wallpaper backdrop</Label>
              </div>
            </div>
            <div className={cn("grid grid-cols-3 gap-5 @3xl:col-span-8", !c.backdrop && "pointer-events-none opacity-40")}>
              <Range id="opacity" label="Opacity" value={c.opacity} unit="%" max={100} onChange={(opacity) => s.patch({ opacity })} />
              <Range id="blur" label="Blur" value={c.blur} unit="px" max={40} onChange={(blur) => s.patch({ blur })} />
              <Range id="dim" label="Dim" value={c.dim} unit="%" max={80} onChange={(dim) => s.patch({ dim })} />
            </div>
          </div>
        </Panel>

        <Section title={we.length ? `Wallpaper Engine · ${we.length}` : "Wallpaper Engine"}
          note={<span className="flex items-center gap-3">{skipped > 0 && <span className="text-[12px] text-dim">{skipped} can't be used here</span>}<Button size="sm" variant="outline" className="rounded-[6px]" onClick={rescan} disabled={scanning}><RefreshCw className={cn(scanning && "animate-spin")} /> Look again</Button></span>}>
          {we.length === 0 && (
            <div className="col-span-full rounded-[var(--lv-radius)] bg-raised p-5 text-[13px] text-dim ring-1 ring-line">
              <p>{s.we.scanning || scanning ? "Looking for your Wallpaper Engine library…" : s.we.emptyNotice || "No Wallpaper Engine library found. Your Wallpaper Engine wallpapers show up here on their own."}</p>
              {!s.we.scanning && !scanning && <Button variant="outline" className="mt-3 rounded-[6px]" onClick={() => void openUrl("steam://url/SteamWorkshopPage/431960").catch(() => {})}>Open Steam Workshop</Button>}
            </div>
          )}
          {we.map((b) => <Tile key={b.id} bg={b} active={activeId === b.id} onPick={pick} />)}
        </Section>

        <Section title="My images" note={<span className="text-[12px] text-dim">{UPLOAD_RULES}</span>}>
          <button type="button" aria-label="Upload" disabled={uploading} onClick={() => input.current?.click()}
            onDragOver={(e) => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)}
            onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files[0]; if (f) void add(f) }}
            className={cn("flex h-[120px] flex-col items-center justify-center gap-2 rounded-[var(--lv-radius)] border-2 border-dashed bg-raised text-[13px] transition-colors", drag ? "border-hot" : "border-line hover:border-dim")}>
            <Upload className="size-5 text-dim" />
            <span className="font-medium">{uploading ? "Adding…" : "Upload"}</span>
            <span className="text-[11px] text-dim">or drop a file here</span>
          </button>
          <input ref={input} type="file" accept="image/*,video/*" className="hidden" data-testid="upload-input" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void add(f) }} />
          {mine.map((b) => <Tile key={b.id} bg={b} active={activeId === b.id} onPick={pick} />)}
        </Section>

        <Section title="Built-in">
          {builtin.map((b) => <Tile key={b.id} bg={b} active={activeId === b.id} onPick={pick} />)}
        </Section>
      </div>
    </>
  )
}
