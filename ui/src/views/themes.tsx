import { useMemo, useState } from "react"
import { Search, Shuffle } from "lucide-react"
import { motion, AnimatePresence } from "motion/react"
import { toast } from "sonner"
import { Slider } from "@/components/ui/slider"
import { Switch } from "@/components/ui/switch"
import { Label } from "@/components/ui/label"
import { Button } from "@/components/ui/button"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { ThemeTile } from "@/components/theme-tile"
import { CATEGORIES, THEMES, type Category } from "@/themes"
import { useStore } from "@/store"
import { cn } from "@/lib/utils"
import { PageHeader, Panel } from "./common"
import { MiniDashboard } from "./preview"

function Row({ id, label, value, unit, min, max, onChange }: { id: string; label: string; value: number; unit: string; min: number; max: number; onChange: (n: number) => void }) {
  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-center justify-between text-[13px]"><Label htmlFor={id}>{label}</Label><span className="font-mono text-[12px] text-white/60 tabular-nums">{value}{unit}</span></div>
      <Slider id={id} value={[value]} min={min} max={max} step={1} onValueChange={(v) => onChange(v[0])} />
    </div>
  )
}

export function ThemesView() {
  const s = useStore()
  const [cat, setCat] = useState<"All" | Category>("All")
  const [q, setQ] = useState("")
  const list = useMemo(() => THEMES.filter((t) => (cat === "All" || t.cat === cat) && t.name.toLowerCase().includes(q.toLowerCase())), [cat, q])
  return (
    <div className="flex flex-col pb-8">
      <PageHeader eyebrow={`Themes · ${THEMES.length}`} title="Pick a whole new look."
        right={<div className="flex gap-2">
          <Button variant="outline" className="h-10 rounded-xl" onClick={() => { const t = THEMES[Math.floor(Math.random() * THEMES.length)]; s.setTheme(t.id); toast(`Surprise: ${t.name}`) }}><Shuffle /> Surprise me</Button>
          <Button className="h-10 rounded-xl px-4" onClick={() => toast.success(`${s.theme.name} applied to every app`, { description: "Sent once after you stop dragging, never on every slider tick." })}>Apply to all apps</Button>
        </div>}>
        Each theme restyles the full dashboard: wallpaper, sidebar, chat, prompt and search bars, task output panel, font, corners and accent.
      </PageHeader>
      <div className="grid grid-cols-12 gap-4 px-8">
        <div className="col-span-7 flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <label className="flex h-10 flex-1 items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 text-[13px]">
              <Search className="size-4 text-white/45" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search themes" className="flex-1 bg-transparent outline-none placeholder:text-white/40" />
            </label>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(["All", ...CATEGORIES] as const).map((c) => (
              <button key={c} onClick={() => setCat(c)} className={cn("relative h-8 rounded-full px-3.5 text-[12px] transition", cat === c ? "text-black" : "text-white/65 hover:text-white")}>
                {cat === c && <motion.span layoutId="cat-pill" className="absolute inset-0 rounded-full bg-white" transition={{ type: "spring", stiffness: 500, damping: 36 }} />}
                <span className="relative">{c} <span className={cat === c ? "text-black/50" : "text-white/35"}>{c === "All" ? THEMES.length : THEMES.filter((t) => t.cat === c).length}</span></span>
              </button>
            ))}
          </div>
          <motion.div layout className="grid grid-cols-3 gap-3">
            <AnimatePresence mode="popLayout">
              {list.map((t, i) => (
                <motion.div key={t.id} layout initial={{ opacity: 0, scale: 0.92 }} animate={{ opacity: 1, scale: 1, transition: { delay: Math.min(i, 12) * 0.02 } }} exit={{ opacity: 0, scale: 0.9 }}>
                  <ThemeTile t={t} active={s.themeId === t.id} onPick={() => s.setTheme(t.id)} />
                </motion.div>
              ))}
            </AnimatePresence>
          </motion.div>
        </div>
        <div className="sticky top-4 col-span-5 flex h-fit flex-col gap-4">
          <Panel className="overflow-hidden p-0"><MiniDashboard className="h-[300px]" /></Panel>
          <Panel>
            <div className="grid grid-cols-3 gap-5">
              <Row id="glass" label="Glass" value={s.glass} unit="%" min={0} max={95} onChange={s.setGlass} />
              <Row id="blur" label="Blur" value={s.blur} unit="px" min={0} max={36} onChange={s.setBlur} />
              <Row id="dim" label="Dim" value={s.dim} unit="%" min={0} max={80} onChange={s.setDim} />
            </div>
            <div className="flex flex-col gap-2">
              <Label>Edge</Label>
              <ToggleGroup type="single" value={s.edge} onValueChange={(v) => v && s.setEdge(v as typeof s.edge)} variant="outline">
                <ToggleGroupItem value="specular">Specular</ToggleGroupItem><ToggleGroupItem value="hairline">Hairline</ToggleGroupItem>
                <ToggleGroupItem value="glow">Accent glow</ToggleGroupItem><ToggleGroupItem value="none">None</ToggleGroupItem>
              </ToggleGroup>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[13px] text-white/70">More control over fonts, layout and clutter</span>
              <Button variant="outline" size="sm" className="rounded-lg" onClick={() => s.setView("tweaks")}>Open Tweaks</Button>
            </div>
            <div className="flex items-center gap-2"><Switch id="motion" checked={s.motion} onCheckedChange={s.setMotion} /><Label htmlFor="motion">Motion and animated wallpapers</Label></div>
          </Panel>
        </div>
      </div>
    </div>
  )
}
