import { ArrowRight, Cpu, MemoryStick, MonitorSmartphone } from "lucide-react"
import { motion } from "motion/react"
import { Radar } from "loading-dev"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { Badge } from "@/components/ui/badge"
import NumberTicker from "@/components/fancy/text/basic-number-ticker"
import Typewriter from "@/components/fancy/text/typewriter"
import CirclingElements from "@/components/fancy/blocks/circling-elements"
import { Logo, NAMES } from "@/brand"
import { BrandLogo } from "@/logos"
import { THEMES } from "@/themes"
import { useStore } from "@/store"
import { PageHeader, Panel, Stat } from "./common"
import { MiniDashboard } from "./preview"

const ORBIT = ["claude", "chatgpt", "codex", "kimi", "deepseek", "ollama", "antigravity", "opencode"]

export function StudioView() {
  const s = useStore()
  const styled = s.apps.filter((a) => a.status === "styled")
  const surfaces = styled.reduce((n, a) => n + a.surfaces, 0)
  const name = NAMES.find((n) => n.id === s.nameId)!.name
  return (
    <div className="flex flex-col pb-8">
      <div className="grid grid-cols-12 items-center gap-4 px-8 pt-6">
        <div className="col-span-7">
          <PageHeader eyebrow={`${name} Studio`} title="Every AI app, one glass."
            right={null}>
            {THEMES.length} themes, your own 4K wallpapers and your Wallpaper Engine library, on Claude, ChatGPT, Codex, Kimi and the rest. Closing this window keeps it all running.
          </PageHeader>
          <div className="flex gap-2 px-8">
            <Button onClick={() => s.setView("themes")} className="h-11 rounded-xl px-5">Browse themes <ArrowRight /></Button>
            <Button variant="outline" onClick={() => s.setView("panel")} className="h-11 rounded-xl px-5">Try the corner panel</Button>
          </div>
        </div>
        {/* orbiting brand marks around our mark */}
        <div className="relative col-span-5 grid h-[300px] place-items-center">
          <motion.div className="absolute size-[250px] rounded-full border border-white/10" animate={s.motion ? { rotate: 360 } : {}} transition={{ duration: 60, repeat: Infinity, ease: "linear" }} style={{ borderStyle: "dashed" }} />
          <div className="absolute size-[150px] rounded-full bg-[radial-gradient(circle,rgba(245,211,10,.22),transparent_70%)] blur-xl" />
          <motion.div initial={{ rotateY: -30, rotateX: 15 }} animate={{ rotateY: 0, rotateX: 0 }} whileHover={{ rotateY: 180 }} transition={{ type: "spring", stiffness: 80, damping: 12 }} style={{ transformPerspective: 600 }}
            className="glass relative z-10 grid size-[92px] place-items-center rounded-[28px]">
            <Logo id={s.logoId} size={52} animated={s.motion} />
          </motion.div>
          <div className="absolute grid size-[250px] place-items-center">
            <CirclingElements radius={125} duration={s.motion ? 28 : 100000} pauseOnHover className="size-0">
              {ORBIT.map((id) => (
                <div key={id}><BrandLogo id={id} size={18} tile /></div>
              ))}
            </CirclingElements>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-12 gap-4 px-8 pt-4">
        <Panel className="col-span-8 overflow-hidden p-0">
          <MiniDashboard className="h-[300px]" />
          <div className="flex items-center justify-between border-t border-white/10 px-5 py-4">
            <div className="flex flex-col">
              <span className="text-[15px] font-semibold">{s.theme.name}</span>
              <span className="text-[12px] text-white/55">{s.theme.cat} · Glass {s.glass}% · Blur {s.blur}px</span>
            </div>
            <Badge variant="outline" className="border-[#F5D30A]/40 text-[#F5D30A]">Live on {styled.length} apps</Badge>
          </div>
        </Panel>

        <Panel className="col-span-4" title="Smart Mode" action={<Switch checked={s.smart} onCheckedChange={s.setSmart} aria-label="Smart Mode" />}>
          <div className="flex items-center gap-4">
            <div className="grid size-16 place-items-center rounded-2xl border border-white/10">
              <Radar size={34} color={s.smart ? "#F5D30A" : "rgba(255,255,255,.3)"} playState={s.smart && s.motion ? "running" : "paused"} />
            </div>
            <div className="flex flex-col">
              <span className="text-[28px] leading-none font-semibold tabular-nums"><NumberTicker key={surfaces} from={0} target={surfaces} transition={{ duration: 1.2, ease: "easeOut" }} /></span>
              <span className="text-[12px] text-white/55">surfaces mapped</span>
            </div>
          </div>
          <div className="min-h-[96px] rounded-xl bg-black/40 p-3 font-mono text-[11px] leading-relaxed">
            <Typewriter text={["claude.ai  → sidebar, composer, artifacts", "chatgpt    → composer, task output panel", "codex      → right-side output, search bar", "skipping   → code blocks, terminals"]}
              speed={28} waitTime={1400} deleteSpeed={14} cursorChar="▍" className="text-white/75" />
          </div>
          <p className="text-[12px] leading-relaxed text-white/50">Reads each app's layout and themes what you look at. Code and terminals stay sharp.</p>
        </Panel>

        <Panel className="col-span-12" title="Impact on this PC">
          <div className="grid grid-cols-4 gap-6">
            <Stat label="Apps styled" value={<NumberTicker from={0} target={styled.length} transition={{ duration: 0.8 }} />} sub={`${s.apps.length} detected`} />
            <Stat label="CPU" value={s.perf ? `${((s.perf.shell?.shell?.cpu || 0) + (s.perf.engine?.cpu || 0)).toFixed(2)}%` : "—"} sub="Budget: under 1%" />
            <Stat label="Blur layers" value={s.perf ? String(Math.max(0, ...s.perf.hosts.map((h: any) => h.blurLayers || 0))) : "—"} sub="Hard cap: 3 per app" />
            <Stat label="Memory" value={s.perf ? `${(s.perf.shell?.shell?.rssMB || 0) + (s.perf.engine?.rssMB || 0)} MB` : "—"} sub="Engine + tray" />
          </div>
          <div className="flex items-center gap-6 text-[11px] text-white/45">
            <span className="flex items-center gap-1.5"><Cpu className="size-3.5" /> Effects pause in hidden windows</span>
            <span className="flex items-center gap-1.5"><MemoryStick className="size-3.5" /> Videos re-encoded to your screen size</span>
            <span className="flex items-center gap-1.5"><MonitorSmartphone className="size-3.5" /> No app files are modified</span>
          </div>
        </Panel>

        <Panel className="col-span-12" title="Connected apps" action={<Button variant="ghost" size="sm" onClick={() => s.setView("apps")}>Manage <ArrowRight /></Button>}>
          <div className="grid grid-cols-4 gap-3">
            {s.apps.map((a, i) => (
              <motion.div key={a.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}
                className="flex items-center gap-3 rounded-xl border border-white/8 bg-white/[0.03] p-3">
                <BrandLogo id={a.id} size={18} tile dim={a.status !== "styled"} />
                <div className="flex min-w-0 flex-col">
                  <span className="text-[13px] font-medium">{a.name}</span>
                  <span className="truncate text-[11px] text-white/45">{a.status === "styled" ? `${a.surfaces} surfaces` : a.status === "scanning" ? "Scanning…" : a.status === "paused" ? "Paused" : "Not running"}</span>
                </div>
                <span className={`ml-auto size-1.5 rounded-full ${a.status === "styled" ? "bg-[#F5D30A]" : "bg-white/20"}`} />
              </motion.div>
            ))}
          </div>
        </Panel>
      </div>
    </div>
  )
}
