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
import { PageHeader, Panel, StatusDot, appDetail } from "./common"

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
        right={<Button className="h-9 rounded-[6px] px-4 font-semibold" disabled={busy} onClick={rescan}><RefreshCw className={cn(busy && "animate-spin")} /> Look for apps</Button>}>
        Your AI apps. Every one uses your theme; turn one off or give it its own.
      </PageHeader>
      <Panel flush className="gap-0 overflow-hidden">
        {s.apps.length === 0 && <p className="p-6 text-[13px] text-dim">No supported AI apps found on this PC yet.</p>}
        {s.apps.map((a, i) => {
          const on = s.config.perApp?.[a.id]?.enabled !== false && a.status !== "paused"
          const blocked = a.status === "native-only"
          const canOpen = !["styled", "scanning", "paused", "native-only", "not-installed"].includes(a.status)
          const attention = a.status === "needs-relaunch" || a.status === "native-only"
          return (
            <div key={a.id} className={cn("flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3", i > 0 && "border-t border-line")}>
              <BrandLogo id={a.id} size={18} tile dim={a.status !== "styled"} />
              <div className="flex min-w-[140px] flex-1 flex-col">
                <span className="flex items-center gap-2 text-[14px] font-medium">{a.name}<StatusDot status={a.status} /></span>
                <span className={cn("text-[12px]", attention ? "text-warn" : "text-dim")}>{appDetail(a, themeById(s.themeFor(a)).name, s.config.backdrop)}</span>
              </div>
              {canOpen && <Button size="sm" variant="outline" className="rounded-[6px]" onClick={() => open(a)}>{a.status === "needs-relaunch" ? "Restart" : "Open"}</Button>}
              <Select disabled={blocked} value={a.theme || "global"} onValueChange={(v) => s.setAppTheme(a.id, v)}>
                <SelectTrigger size="sm" className="w-[190px]" aria-label={`Theme for ${a.name}`}><SelectValue /></SelectTrigger>
                <SelectContent><SelectGroup><SelectItem value="global">Same as everywhere</SelectItem>{THEMES.map((t) => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}</SelectGroup></SelectContent>
              </Select>
              <Switch aria-label={`Theme ${a.name}`} disabled={blocked} checked={on && !blocked} onCheckedChange={(v) => s.setAppEnabled(a.id, v)} />
            </div>
          )
        })}
      </Panel>
    </>
  )
}
