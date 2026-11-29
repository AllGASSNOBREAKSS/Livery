import { useState } from "react"
import { RefreshCw } from "lucide-react"
import { toast } from "sonner"
import { api } from "@/lib/engine"
import { Switch } from "@/components/ui/switch"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useStore, type AppState } from "@/store"
import { statusText } from "@/lib/look"
import { THEMES } from "@/themes"
import { BrandLogo } from "@/logos"
import { cn } from "@/lib/utils"
import { PageHeader } from "./common"

export function AppsView() {
  const s = useStore()
  const [busy, setBusy] = useState(false)

  async function rescan() {
    setBusy(true)
    try { await api("/api/platforms/rescan", "POST", {}); await s.refresh() }
    catch (e) { toast.error((e as Error).message) }
    finally { setBusy(false) }
  }
  async function open(a: AppState) {
    const restart = a.status === "needs-relaunch"
    if (restart && !window.confirm(`This will close ${a.name}. Unsaved drafts may be lost. Restart it with Livery?`)) return
    try { await api(`/api/platforms/${a.id}/launch`, "POST", { confirm: true, restart }); toast(`Opening ${a.name}`); await s.refresh() }
    catch (e) { toast.error((e as Error).message) }
  }

  return (
    <div className="flex flex-col pb-8">
      <PageHeader eyebrow="Apps" title="Your AI apps."
        right={<Button variant="outline" className="h-10 rounded-xl" disabled={busy} onClick={rescan}><RefreshCw className={cn(busy && "animate-spin")} /> Look for apps</Button>}>
        Every app uses your theme. Turn one off, or give it a different theme.
      </PageHeader>
      <div className="flex flex-col gap-2 px-8">
        {s.apps.length === 0 && <p className="glass-flat rounded-2xl p-6 text-[13px] text-white/60">No supported AI apps found on this PC yet.</p>}
        {s.apps.map((a) => {
          const on = s.config.perApp?.[a.id]?.enabled !== false && a.status !== "paused"
          const blocked = a.status === "native-only"
          const canOpen = !["styled", "scanning", "paused", "native-only", "not-installed"].includes(a.status)
          return (
            <div key={a.id} className="glass-flat flex items-center gap-4 rounded-2xl px-5 py-3.5">
              <BrandLogo id={a.id} size={18} tile dim={a.status !== "styled"} />
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="text-[14px] font-medium">{a.name}</span>
                <span className="text-[12px] text-white/50">{statusText(a)}</span>
              </div>
              {canOpen && <Button size="sm" variant="outline" className="rounded-lg" onClick={() => open(a)}>{a.status === "needs-relaunch" ? "Restart" : "Open"}</Button>}
              <Select disabled={blocked} value={a.theme || "global"} onValueChange={(v) => s.setAppTheme(a.id, v)}>
                <SelectTrigger size="sm" className="w-[170px]" aria-label={`Theme for ${a.name}`}><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="global">Same as everywhere</SelectItem>{THEMES.map((t) => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}</SelectContent>
              </Select>
              <Switch aria-label={`Theme ${a.name}`} disabled={blocked} checked={on && !blocked} onCheckedChange={(v) => s.setAppEnabled(a.id, v)} />
            </div>
          )
        })}
      </div>
    </div>
  )
}
