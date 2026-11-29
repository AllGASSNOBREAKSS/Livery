import { ArrowRight } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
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
      <PageHeader title="Home" right={<Button className="h-9 rounded-[6px] px-4 font-semibold" onClick={() => s.setView("themes")}>Change theme</Button>}>
        Every AI app, your look. Pick a theme and a wallpaper, and Livery keeps them on.
      </PageHeader>
      <div className="grid grid-cols-1 gap-4 @4xl:grid-cols-[minmax(0,1fr)_300px]">
        <div className="flex min-w-0 flex-col gap-4">
          <label htmlFor="livery-on" className={cn("flex cursor-pointer items-center gap-4 rounded-[var(--lv-radius)] bg-surface px-5 py-4 ring-1", on ? "ring-hot" : "ring-line")}>
            <Switch id="livery-on" checked={on} onCheckedChange={(enabled) => s.patch({ enabled })} aria-label="Livery on" />
            <span className="flex flex-col">
              <span className="text-[15px] font-semibold">{on ? "Livery is on" : "Livery is off"}</span>
              <span className="text-[12px] text-dim">{on ? `${s.themedCount} of ${s.supportedCount} apps themed` : "Your apps look normal right now."}</span>
            </span>
          </label>
          <Panel flush className="overflow-hidden">
            <LivePreview className="h-[300px]" />
            <div className="flex flex-wrap items-center justify-between gap-4 px-5 pb-4">
              <div className="flex min-w-0 flex-col">
                <span className="text-[15px] font-semibold">{s.theme.name}</span>
                <span className="truncate text-[12px] text-dim">Wallpaper: {s.wallpaperName}</span>
              </div>
              <div className="flex shrink-0 gap-2">
                <Button variant="outline" className="rounded-[6px]" onClick={() => s.setView("themes")}>Change theme</Button>
                <Button variant="outline" className="rounded-[6px]" onClick={() => s.setView("wallpapers")}>Change wallpaper</Button>
              </div>
            </div>
          </Panel>
        </div>
        <Panel title="Apps" action={<Button variant="ghost" size="sm" onClick={() => s.setView("apps")}>All apps <ArrowRight /></Button>}>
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
