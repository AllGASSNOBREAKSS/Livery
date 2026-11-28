import type { ReactNode } from "react"
import { RotateCcw } from "lucide-react"
import { Switch } from "@/components/ui/switch"
import { Slider } from "@/components/ui/slider"
import { Label } from "@/components/ui/label"
import { Button } from "@/components/ui/button"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { FONTS, type FontId } from "@/themes"
import { useStore, type Tweaks } from "@/store"
import { cn } from "@/lib/utils"
import { PageHeader, Panel } from "./common"
import { MiniDashboard } from "./preview"

function Line({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2.5">
      <div className="flex flex-col"><span className="text-[13px]">{label}</span>{hint && <span className="text-[11px] text-white/45">{hint}</span>}</div>
      <div className="shrink-0">{children}</div>
    </div>
  )
}

export function TweaksView() {
  const s = useStore()
  const w = s.tweaks
  const set = <K extends keyof Tweaks>(k: K) => (v: Tweaks[K]) => s.setTweak(k, v)
  const seg = <K extends keyof Tweaks>(k: K, opts: [string, string][]) => (
    <ToggleGroup type="single" size="sm" variant="outline" value={String(w[k])} onValueChange={(v) => v && s.setTweak(k, v as Tweaks[K])}>
      {opts.map(([v, l]) => <ToggleGroupItem key={v} value={v} className="px-2.5 text-[12px]">{l}</ToggleGroupItem>)}
    </ToggleGroup>
  )
  return (
    <div className="flex flex-col pb-8">
      <PageHeader eyebrow="Tweaks" title="Change things you didn't know you could."
        right={<Button variant="outline" className="h-10 rounded-xl" onClick={s.resetTweaks}><RotateCcw /> Reset</Button>}>
        Layout, type, colour, effects and clutter for every AI dashboard. Each switch updates the preview instantly and works on top of any theme.
      </PageHeader>
      <div className="grid grid-cols-12 gap-4 px-8">
        <div className="col-span-7 grid grid-cols-2 content-start gap-4">
          <Panel title="Layout">
            <div className="flex flex-col divide-y divide-white/8">
              <Line label="Sidebar">{seg("sidebar", [["show", "Full"], ["auto", "Slim"], ["hidden", "Off"]])}</Line>
              <Line label="Chat width">{seg("chatWidth", [["narrow", "S"], ["normal", "M"], ["wide", "L"], ["full", "Max"]])}</Line>
              <Line label="Density">{seg("density", [["comfortable", "Cozy"], ["compact", "Tight"]])}</Line>
              <Line label="Prompt bar">{seg("composer", [["docked", "Docked"], ["floating", "Floating"]])}</Line>
              <Line label="Task output panel" hint="Right side in Codex, ChatGPT"><Switch checked={w.taskPanel} onCheckedChange={set("taskPanel")} /></Line>
              <Line label="Zen focus" hint="Only the conversation"><Switch checked={w.zen} onCheckedChange={set("zen")} /></Line>
            </div>
          </Panel>
          <Panel title="Type">
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-2"><Label>Font</Label>
                <Select value={w.font} onValueChange={(v) => s.setTweak("font", v as "theme" | FontId)}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="theme">Theme font</SelectItem>{(Object.keys(FONTS) as FontId[]).map((f) => <SelectItem key={f} value={f} style={{ fontFamily: FONTS[f].css }}>{FONTS[f].label}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="flex flex-col gap-2"><div className="flex justify-between text-[13px]"><Label>Text size</Label><span className="font-mono text-white/55">{w.fontSize}px</span></div><Slider value={[w.fontSize]} min={12} max={20} onValueChange={(v) => s.setTweak("fontSize", v[0])} /></div>
              <div className="flex flex-col gap-2"><div className="flex justify-between text-[13px]"><Label>Line height</Label><span className="font-mono text-white/55">{w.lineHeight.toFixed(2)}</span></div><Slider value={[w.lineHeight * 100]} min={120} max={200} onValueChange={(v) => s.setTweak("lineHeight", v[0] / 100)} /></div>
            </div>
          </Panel>
          <Panel title="Colour and shape">
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-2"><Label>Accent</Label>
                <div className="flex flex-wrap gap-2">
                  {["theme", "#F5D30A", "#ffffff", "#a1a1aa", "#ff2a6d", "#00e6a7", "#18c8ff", "#bd93f9", "#ff9100"].map((c) => (
                    <button key={c} aria-label={c} onClick={() => s.setTweak("accent", c)} className={cn("size-8 rounded-full border transition", w.accent === c ? "scale-110 border-white ring-2 ring-white/30" : "border-white/20")}
                      style={{ background: c === "theme" ? `conic-gradient(${s.theme.accent} 0 50%,transparent 50%)` : c }} />
                  ))}
                  <label className="relative grid size-8 cursor-pointer place-items-center overflow-hidden rounded-full border border-dashed border-white/40 text-[10px] text-white/60">+<input type="color" className="absolute inset-0 opacity-0" onChange={(e) => s.setTweak("accent", e.target.value)} aria-label="Custom accent" /></label>
                </div>
              </div>
              <div className="flex flex-col gap-2"><Label>Your message bubble</Label>{seg("bubble", [["glass", "Glass"], ["accent", "Accent"], ["outline", "Line"], ["none", "None"]])}</div>
              <div className="flex flex-col gap-2"><div className="flex justify-between text-[13px]"><Label>Corner radius</Label><span className="font-mono text-white/55">{w.radius === "theme" ? "theme" : `${w.radius}px`}</span></div>
                <Slider value={[w.radius === "theme" ? s.theme.radius : w.radius]} min={0} max={28} onValueChange={(v) => s.setTweak("radius", v[0])} /></div>
            </div>
          </Panel>
          <Panel title="Effects">
            <div className="flex flex-col divide-y divide-white/8">
              <Line label="Film grain"><Switch checked={w.grain} onCheckedChange={set("grain")} /></Line>
              <Line label="CRT scanlines"><Switch checked={w.scanlines} onCheckedChange={set("scanlines")} /></Line>
              <Line label="Vignette"><Switch checked={w.vignette} onCheckedChange={set("vignette")} /></Line>
              <Line label="Accent glow"><Switch checked={w.glow} onCheckedChange={set("glow")} /></Line>
              <Line label="Cursor trail" hint="Fancy pixel trail"><Switch checked={w.cursorTrail} onCheckedChange={set("cursorTrail")} /></Line>
            </div>
          </Panel>
          <Panel title="Clean-up" className="col-span-2">
            <div className="grid grid-cols-2 gap-x-6 divide-white/8">
              <Line label="Hide upgrade and upsell banners"><Switch checked={w.hideUpgrade} onCheckedChange={set("hideUpgrade")} /></Line>
              <Line label="Hide the AI-disclaimer line"><Switch checked={w.hideDisclaimer} onCheckedChange={set("hideDisclaimer")} /></Line>
              <Line label="Hide the model picker"><Switch checked={w.hideModelPicker} onCheckedChange={set("hideModelPicker")} /></Line>
              <Line label="Day and night themes" hint="Light by day, dark after sunset"><Switch checked={w.autoDayNight} onCheckedChange={set("autoDayNight")} /></Line>
            </div>
          </Panel>
        </div>
        <div className="sticky top-4 col-span-5 h-fit">
          <Panel className="overflow-hidden p-0"><MiniDashboard className="h-[460px]" big /></Panel>
        </div>
      </div>
    </div>
  )
}
