import { useState } from "react"
import { RefreshCw } from "lucide-react"
import { toast } from "sonner"
import { api } from "@/lib/engine"
import { Switch } from "@/components/ui/switch"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useStore, type AppState } from "@/store"
import { THEMES, themeById } from "@/themes"
import { BrandLogo } from "@/logos"
import { cn } from "@/lib/utils"
import { AUTO_ATTACH_DESC, PageHeader, Panel, SectionHead, StatusDot, appDetail } from "./common"

export function AppsView() {
  const s = useStore()
  const [busy, setBusy] = useState(false)

  async function rescan() {
    setBusy(true)
    try { await api("/api/platforms/rescan", "POST", {}); await s.refresh() }
    catch (e) { toast.error(`Could not look for apps: ${(e as Error).message}. Try again in a moment.`) }
    finally { setBusy(false) }
  }
  async function open(a: AppState) {
    const restart = a.status === "needs-relaunch"
    if (restart && !window.confirm(`This will close ${a.name}. Unsaved drafts may be lost. Restart it with Livery?`)) return
    try { await api(`/api/platforms/${a.id}/launch`, "POST", { confirm: true, restart }); toast(`Opening ${a.name}`); await s.refresh() }
    catch (e) { toast.error(`Could not open ${a.name}: ${(e as Error).message}`) }
  }

  return (
    <>
      <PageHeader title="Apps"
        right={<>
          <label htmlFor="auto-attach-apps" title={AUTO_ATTACH_DESC} className="flex h-9 cursor-pointer items-center gap-2.5 rounded-[8px] bg-raised px-3 text-[13px] font-medium ring-1 ring-line">
            <Switch id="auto-attach-apps" aria-label="Always launch with Livery" checked={s.settings.autoAttach !== false} onCheckedChange={(v) => s.patch({ settings: { autoAttach: v } })} />
            Always launch with Livery
          </label>
          <Button className="h-9 rounded-[8px] px-4 font-semibold" disabled={busy} onClick={rescan}><RefreshCw className={cn(busy && "animate-spin")} /> Look for apps</Button>
        </>}>
        Your AI apps. Every one uses your theme; turn one off or give it its own.
      </PageHeader>
      <Panel flush className="gap-0 overflow-hidden">
        <div className="border-b border-line px-5 py-4"><SectionHead title="Supported apps" desc="The switch turns Livery on or off for that app. The menu gives it its own theme instead of the one you picked." /></div>
        <p className="border-b border-line bg-raised px-5 py-2.5 text-[12px] text-dim" data-testid="auto-attach-note">{s.settings.autoAttach !== false ? AUTO_ATTACH_DESC : "Always launch with Livery is off: apps you open yourself stay as they are until you restart them from here."}</p>
        {s.apps.length === 0 && <p className="p-6 text-[13px] text-dim">No supported AI apps found on this PC yet.</p>}
        {s.apps.map((a, i) => {
          // Studio's own switch wins over the last app snapshot, so a flip shows the same frame.
          const own = s.config.perApp?.[a.id]?.enabled
          const on = typeof own === "boolean" ? own : a.status !== "paused"
          const blocked = a.status === "native-only"
          const canOpen = !["styled", "scanning", "paused", "native-only", "not-installed"].includes(a.status)
          const attention = a.status === "needs-relaunch" || a.status === "native-only"
          return (
            <div key={a.id} className={cn("flex items-center gap-4 px-5 py-3.5", i > 0 && "border-t border-line")}>
              <span className="lv-glow-icon grid"><BrandLogo id={a.id} size={18} tile dim={a.status !== "styled"} /></span>
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex items-center gap-2 text-[14px] font-medium">{a.name}<StatusDot status={a.status} /></span>
                <span className={cn("text-[12px] leading-snug", attention ? "text-warn" : "text-dim")}>{appDetail(a, themeById(s.themeFor(a)).name, s.config.backdrop)}</span>
              </div>
              <div className="flex shrink-0 items-center gap-3">
                {blocked && a.id === "claude" && <Button size="sm" variant="outline" className="rounded-[6px]" onClick={() => s.setView("settings")}>Set up Companion</Button>}
                {canOpen && <Button size="sm" variant="outline" className="rounded-[6px]" onClick={() => open(a)}>{a.status === "needs-relaunch" ? "Restart" : "Open"}</Button>}
                {/* An app that refuses themes has nothing to pick or switch here. */}
                {!blocked && <>
                  <Select value={s.appThemeId(a)} onValueChange={(v) => s.setAppTheme(a.id, v)}>
                    <SelectTrigger size="sm" className="w-[192px]" aria-label={`Theme for ${a.name}`}><SelectValue /></SelectTrigger>
                    <SelectContent><SelectGroup><SelectItem value="global">Same as everywhere</SelectItem>{THEMES.map((t) => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}</SelectGroup></SelectContent>
                  </Select>
                  <Switch aria-label={`Theme ${a.name}`} checked={on} onCheckedChange={(v) => s.setAppEnabled(a.id, v)} />
                </>}
              </div>
            </div>
          )
        })}
      </Panel>
    </>
  )
}
