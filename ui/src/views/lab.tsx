import { useState } from "react"
import { Check } from "lucide-react"
import { toast } from "sonner"
import { Dither } from "@/components/ui/dither"
import { Switch } from "@/components/ui/switch"
import { Label } from "@/components/ui/label"
import { Slider } from "@/components/ui/slider"
import { Button } from "@/components/ui/button"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import TextRotate from "@/components/fancy/text/text-rotate"
import LetterSwapForward from "@/components/fancy/text/letter-swap-forward-anim"
import { LOGOS, Logo, NAMES, YELLOW, type LogoId } from "@/brand"
import { useStore } from "@/store"
import { cn } from "@/lib/utils"
import { PageHeader, Panel } from "./common"

type Bg = "black" | "white" | "yellow" | "glass" | "dither" | "busy"
const BG: Record<Bg, { label: string; ink: string; className: string }> = {
  black: { label: "Black", ink: "#FFFFFF", className: "bg-black" },
  white: { label: "White", ink: "#0A0A0A", className: "bg-white" },
  yellow: { label: "Yellow", ink: "#0A0A0A", className: "bg-[#F5D30A]" },
  glass: { label: "Glass", ink: "#FFFFFF", className: "bg-white/10 backdrop-blur-xl" },
  dither: { label: "Dither", ink: "#FFFFFF", className: "" },
  busy: { label: "Busy photo", ink: "#FFFFFF", className: "bg-[conic-gradient(from_30deg,#ff3d00,#2979ff,#00e676,#ffea00,#d500f9,#ff3d00)]" },
}
const SIZES = [16, 20, 24, 32, 48, 64, 128]

function Tile({ bg, children, className }: { bg: Bg; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("relative isolate grid place-items-center overflow-hidden rounded-xl", BG[bg].className, className)}>
      {bg === "dither" && <Dither pattern="horizon" colors={["#050505", "#3a3a3a", "#9a9a9a", YELLOW]} dotSize={2} speed={0} className="-z-10" />}
      {children}
    </div>
  )
}

export function LabView() {
  const s = useStore()
  const [bg, setBg] = useState<Bg>("black")
  const [blur, setBlur] = useState(0)
  const [mono, setMono] = useState(false)
  const [animated, setAnimated] = useState(true)
  const ink = BG[bg].ink
  const name = NAMES.find((n) => n.id === s.nameId)!

  return (
    <div className="flex flex-col pb-8">
      <PageHeader eyebrow="Logo lab · stress test" title="Break the mark before you ship it.">
        Every candidate at real sizes, on every background, in the taskbar, the tray, a browser tab and inside a dashboard. Blur it to check it still reads at a glance.
      </PageHeader>

      <div className="flex flex-col gap-4 px-8">
        <Panel>
          <div className="flex flex-wrap items-end gap-6">
            <div className="flex flex-col gap-2"><Label>Background</Label>
              <ToggleGroup type="single" variant="outline" value={bg} onValueChange={(v) => v && setBg(v as Bg)}>
                {(Object.keys(BG) as Bg[]).map((k) => <ToggleGroupItem key={k} value={k}>{BG[k].label}</ToggleGroupItem>)}
              </ToggleGroup>
            </div>
            <div className="flex w-[200px] flex-col gap-2"><Label>Squint test (blur {blur}px)</Label><Slider value={[blur]} max={6} step={0.5} onValueChange={(v) => setBlur(v[0])} /></div>
            <div className="flex items-center gap-2"><Switch id="mono" checked={mono} onCheckedChange={setMono} /><Label htmlFor="mono">One colour</Label></div>
            <div className="flex items-center gap-2"><Switch id="anim" checked={animated} onCheckedChange={setAnimated} /><Label htmlFor="anim">Motion</Label></div>
          </div>
        </Panel>

        {/* Size ladder per logo */}
        <div className="grid grid-cols-2 gap-4">
          {LOGOS.map((l) => {
            const chosen = s.logoId === l.id
            return (
              <Panel key={l.id} className={cn(chosen && "border-[#F5D30A]/60")}
                title={`${l.name} — ${l.idea}`}
                action={<Button size="sm" variant={chosen ? "default" : "outline"} className="rounded-lg" onClick={() => { s.setLogoId(l.id); toast.success(`${l.name} is now the app mark`) }}>{chosen ? <><Check /> In use</> : "Use this"}</Button>}>
                <Tile bg={bg} className="h-[170px]">
                  <div className="flex items-end gap-5" style={{ filter: `blur(${blur}px)` }}>
                    {SIZES.map((px) => (
                      <div key={px} className="flex flex-col items-center gap-2">
                        <Logo id={l.id} size={px} animated={animated} mono={mono} ink={ink} />
                        <span className="font-mono text-[9px]" style={{ color: ink, opacity: 0.5 }}>{px}</span>
                      </div>
                    ))}
                  </div>
                </Tile>
              </Panel>
            )
          })}
        </div>

        {/* In-context mockups */}
        <div className="grid grid-cols-3 gap-4">
          <Panel title="Windows taskbar + tray">
            <div className="flex h-12 items-center gap-1 rounded-lg bg-[#1c1c1c]/90 px-2 backdrop-blur" style={{ filter: `blur(${blur}px)` }}>
              {["#3b82f6", "#22c55e", "#ef4444"].map((c) => <span key={c} className="size-7 rounded-md" style={{ background: c, opacity: 0.7 }} />)}
              <span className="grid size-9 place-items-center rounded-md bg-white/10 ring-1 ring-white/20"><Logo id={s.logoId} size={24} animated={animated} mono={mono} /></span>
              <div className="ml-auto flex items-center gap-2 pr-1">
                <Logo id={s.logoId} size={16} animated={false} mono={mono} />
                <span className="text-[10px] text-white/70">13:29</span>
              </div>
            </div>
          </Panel>
          <Panel title="Browser tab favicon">
            <div className="flex h-12 items-end gap-1 rounded-lg bg-[#2a2a2a] px-2 pt-2" style={{ filter: `blur(${blur}px)` }}>
              <div className="flex h-9 w-[180px] items-center gap-2 rounded-t-lg bg-[#3a3a3a] px-3 text-[11px] text-white/80"><Logo id={s.logoId} size={16} animated={false} mono={mono} /> {name.name} Studio</div>
              <div className="flex h-8 w-[120px] items-center gap-2 rounded-t-lg px-3 text-[11px] text-white/40"><span className="size-3 rounded-sm bg-white/30" /> ChatGPT</div>
            </div>
          </Panel>
          <Panel title="Corner orb on a busy dashboard">
            <Tile bg="busy" className="h-12 justify-items-end px-3" >
              <span className="grid size-9 place-items-center rounded-full border border-white/30 bg-black/50 backdrop-blur-xl" style={{ filter: `blur(${blur}px)` }}><Logo id={s.logoId} size={20} animated={animated} mono={mono} /></span>
            </Tile>
          </Panel>
        </div>

        {/* Names */}
        <Panel title="Name candidates" action={<span className="text-[12px] text-white/50">Hover a name to animate it. Click to try it across the whole app.</span>}>
          <div className="flex items-center gap-3 text-[40px] font-semibold tracking-[-0.03em]">
            <Logo id={s.logoId} size={44} animated={animated} />
            <TextRotate texts={NAMES.map((n) => n.name)} rotationInterval={2200} staggerDuration={0.02} staggerFrom="last"
              mainClassName="overflow-hidden" splitLevelClassName="overflow-hidden" initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "-120%" }}
              transition={{ type: "spring", damping: 30, stiffness: 400 }} />
          </div>
          <div className="grid grid-cols-4 gap-3">
            {NAMES.map((n) => {
              const on = s.nameId === n.id
              return (
                <Tooltip key={n.id}>
                  <TooltipTrigger asChild>
                    <button onClick={() => s.setNameId(n.id)} className={cn("flex flex-col gap-2 rounded-xl border p-4 text-left transition", on ? "border-[#F5D30A] bg-[#F5D30A]/8" : "border-white/10 hover:border-white/30")}>
                      <span className="text-[22px] font-semibold tracking-[-0.02em]"><LetterSwapForward label={n.name} staggerFrom="first" /></span>
                      <span className="text-[12px] leading-snug text-white/60">{n.line}</span>
                    </button>
                  </TooltipTrigger>
                  <TooltipContent>{n.note}</TooltipContent>
                </Tooltip>
              )
            })}
          </div>
        </Panel>
      </div>
    </div>
  )
}
