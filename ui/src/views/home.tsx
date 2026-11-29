import { ArrowRight } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { WeConnectButton } from "@/components/we-connect"
import { BrandLogo } from "@/logos"
import { useStore } from "@/store"
import { cn } from "@/lib/utils"
import { PageHeader, Panel, StatusDot, appDetail } from "./common"
import { LivePreview } from "./preview"
import { themeById } from "@/themes"

export function HomeView() {
  const s = useStore()
  const on = s.config.enabled
  return (
    <>
      <PageHeader title="Home" right={<Button className="lv-edge-hover h-9 rounded-[8px] px-4 font-semibold" onClick={() => s.setView("themes")}>Change theme</Button>}>
        Every AI app, your look. See what's on right now and change it in one click.
      </PageHeader>
      <div className="grid grid-cols-1 gap-4 @4xl:grid-cols-[minmax(0,1fr)_300px]">
        <div className="flex min-w-0 flex-col gap-4">
          <label htmlFor="livery-on" className={cn("lv-edge-soft flex cursor-pointer items-center gap-4 rounded-[var(--lv-radius)] bg-surface px-5 py-4 ring-1", on ? "lv-edge ring-hot" : "ring-line")}>
            <Switch id="livery-on" checked={on} onCheckedChange={(enabled) => s.patch({ enabled })} aria-label="Livery on" />
            <span className="flex flex-col">
              <span className="text-[15px] font-semibold">{on ? "Livery is on" : "Livery is off"}</span>
              <span className="text-[12px] text-dim">{on ? `${s.themedCount} of ${s.supportedCount} apps themed. Switch off to see your apps as they normally look.` : "Your apps look normal right now. Switch on to bring your theme back."}</span>
            </span>
          </label>
          <Panel flush className="overflow-hidden">
            <div className="px-5 pt-4"><h2 className="text-[15px] font-semibold">Right now</h2><p className="text-[12.5px] text-dim">A preview of your theme and wallpaper, the way your apps show them.</p></div>
            <LivePreview className="mx-5 h-[280px] rounded-[10px]" />
            <div className="flex flex-wrap items-center justify-between gap-4 px-5 pb-4">
              <div className="flex min-w-0 flex-col">
                <span className="text-[15px] font-semibold">{s.theme.name}</span>
                <span className="truncate text-[12px] text-dim">Wallpaper: {s.wallpaperName}</span>
              </div>
              <div className="flex shrink-0 gap-2">
                <Button variant="outline" className="lv-edge-hover rounded-[8px]" onClick={() => s.setView("themes")}>Change theme</Button>
                <Button variant="outline" className="lv-edge-hover rounded-[8px]" onClick={() => s.setView("wallpapers")}>Change wallpaper</Button>
              </div>
            </div>
          </Panel>
          {!s.weConnected && (
            <Panel title="Wallpaper Engine" desc="Use your Wallpaper Engine library behind your AI apps. Connect once and new wallpapers appear on their own.">
              <WeConnectButton className="self-start" />
            </Panel>
          )}
        </div>
        <Panel title="Your apps" desc="Supported AI apps on this PC and what Livery is doing with each."
          action={<Button variant="ghost" size="sm" onClick={() => s.setView("apps")}>All apps <ArrowRight /></Button>} className="self-start">
          <div className="flex flex-col gap-2.5">
            {s.apps.length === 0 && <p className="text-[13px] text-dim">No supported AI apps found yet. They show up here once installed.</p>}
            {s.apps.map((a) => (
              <div key={a.id} className="flex items-center gap-3">
                <BrandLogo id={a.id} size={14} dim={a.status !== "styled"} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-[13px] font-medium">{a.name}</span>
                  <span className={cn("text-[11px] leading-snug", a.status === "needs-relaunch" || a.status === "native-only" ? "text-warn" : "truncate text-dim")}>{appDetail(a, themeById(s.themeFor(a)).name, s.config.backdrop)}</span>
                </span>
                <StatusDot status={a.status} />
              </div>
            ))}
          </div>
        </Panel>
      </div>
    </>
  )
}
