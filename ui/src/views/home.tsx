import { ArrowRight } from "lucide-react"
import { motion } from "motion/react"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import CirclingElements from "@/components/fancy/blocks/circling-elements"
import { Logo } from "@/brand"
import { BrandLogo } from "@/logos"
import { SUPPORTED_APPS, useStore } from "@/store"
import { cn } from "@/lib/utils"
import { PageHeader, Panel } from "./common"
import { CurrentWallpaper } from "./preview"
import { statusText } from "@/lib/look"

export function HomeView() {
  const s = useStore()
  const on = s.config.enabled
  const themed = s.apps.filter((a) => a.status === "styled").length
  const bg = s.backgrounds.find((b) => b.id === s.config.wallpaper)
  const wallName = s.config.backdrop && bg ? bg.label : `${s.theme.name} art`
  return (
    <div className="flex flex-col pb-8">
      <div className="grid grid-cols-12 items-center gap-4 pt-6">
        <div className="col-span-7">
          <PageHeader eyebrow="Home" title="Every AI app, your look.">
            Pick a theme and a wallpaper. Livery puts them on your AI apps and keeps them there.
          </PageHeader>
          <div className="px-8">
            <label htmlFor="livery-on" className={cn("glass-flat flex w-fit cursor-pointer items-center gap-4 rounded-2xl px-5 py-4", on && "border-[#F5D30A]/50")}>
              <Switch id="livery-on" checked={on} onCheckedChange={(enabled) => s.patch({ enabled })} aria-label="Livery on" />
              <span className="flex flex-col">
                <span className="text-[15px] font-semibold">{on ? "Livery is on" : "Livery is off"}</span>
                <span className="text-[12px] text-white/55">{on ? `Themed apps: ${themed}` : "Your apps look normal right now."}</span>
              </span>
            </label>
          </div>
        </div>
        <div className="relative col-span-5 grid h-[260px] place-items-center">
          <motion.div className="absolute size-[220px] rounded-full border border-dashed border-white/10" animate={s.motion ? { rotate: 360 } : {}} transition={{ duration: 60, repeat: Infinity, ease: "linear" }} />
          <div className="absolute size-[140px] rounded-full bg-[radial-gradient(circle,rgba(245,211,10,.22),transparent_70%)] blur-xl" />
          <div className="glass relative z-10 grid size-[84px] place-items-center rounded-[26px]"><Logo id={s.logoId} size={48} animated={s.motion} /></div>
          <div className="absolute grid size-[220px] place-items-center">
            <CirclingElements radius={110} duration={s.motion ? 28 : 100000} pauseOnHover className="size-0">
              {SUPPORTED_APPS.map((id) => <div key={id}><BrandLogo id={id} size={16} tile /></div>)}
            </CirclingElements>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-12 gap-4 px-8 pt-4">
        <Panel className="col-span-8 overflow-hidden p-0">
          <CurrentWallpaper className="h-[280px]" />
          <div className="flex items-center justify-between gap-4 border-t border-white/10 px-5 py-4">
            <div className="flex min-w-0 flex-col">
              <span className="text-[15px] font-semibold">{s.theme.name}</span>
              <span className="truncate text-[12px] text-white/55">Wallpaper: {wallName}</span>
            </div>
            <div className="flex shrink-0 gap-2">
              <Button variant="outline" className="rounded-xl" onClick={() => s.setView("themes")}>Change theme</Button>
              <Button variant="outline" className="rounded-xl" onClick={() => s.setView("wallpapers")}>Change wallpaper</Button>
            </div>
          </div>
        </Panel>
        <Panel className="col-span-4" title="Apps" action={<Button variant="ghost" size="sm" onClick={() => s.setView("apps")}>All apps <ArrowRight /></Button>}>
          <div className="flex flex-col gap-2">
            {s.apps.length === 0 && <p className="text-[13px] text-white/50">No supported AI apps found yet.</p>}
            {s.apps.map((a) => (
              <div key={a.id} className="flex items-center gap-3">
                <BrandLogo id={a.id} size={14} tile dim={a.status !== "styled"} />
                <span className="text-[13px] font-medium">{a.name}</span>
                <span className="ml-auto text-[11px] text-white/45">{statusText(a)}</span>
              </div>
            ))}
          </div>
        </Panel>
      </div>
    </div>
  )
}
