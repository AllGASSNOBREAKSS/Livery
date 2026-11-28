import { api } from "@/lib/engine"
import { useState } from "react"
import * as Ariakit from "@ariakit/react"
import { RefreshCw } from "lucide-react"
import { Orbit } from "loading-dev"
import { toast } from "sonner"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Switch } from "@/components/ui/switch"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useStore, type AppState } from "@/store"
import { THEMES } from "@/themes"
import { BrandLogo } from "@/logos"
import { PageHeader } from "./common"

const SURFACES: Record<string, string[]> = {
  claude: ["Sidebar", "Composer", "Chat column", "Artifact panel", "Search"],
  chatgpt: ["Sidebar", "Composer", "Chat column", "Task output panel"],
  codex: ["Task list", "Right output panel", "Search bar", "Diff view (kept solid)"],
  kimi: ["Sidebar", "Main", "Chat input"],
}

function Surfaces({ app }: { app: AppState }) {
  return (
    <Ariakit.HovercardProvider placement="right-start" timeout={150}>
      <Ariakit.HovercardAnchor render={<span className="cursor-default text-[13px] font-medium underline decoration-white/20 underline-offset-4" />}>{app.name}</Ariakit.HovercardAnchor>
      <Ariakit.Hovercard gutter={10} className="z-50 w-64 rounded-xl border border-white/12 bg-neutral-950/85 p-3 text-[12px] shadow-2xl backdrop-blur-xl">
        <Ariakit.HovercardHeading className="mb-2 text-[13px] font-semibold">What Smart Mode themes</Ariakit.HovercardHeading>
        <ul className="flex flex-col gap-1 text-white/65">
          {(Object.keys(app.roles || {}).length ? Object.entries(app.roles!).map(([role,count])=>`${role}: ${count}`) : ["Detected on first launch"]).map((x) => <li key={x} className="flex items-center gap-2"><span className="size-1 rounded-full bg-[#F5D30A]" />{x}</li>)}
        </ul>
      </Ariakit.Hovercard>
    </Ariakit.HovercardProvider>
  )
}

export function AppsView() {
  const s = useStore()
  const [rescanning, setRescanning] = useState<string | null>(null)
  const set = (id: string, patch: Partial<AppState>) => s.setApps(s.apps.map((a) => (a.id === id ? { ...a, ...patch } : a)))

  async function rescan(a: AppState) {
    setRescanning(a.id)
    try { await api(`/api/platforms/${a.id}/rescan`,'POST',{}); await s.refresh(); toast.success(`${a.name} rescanned`) }
    catch(e) { toast.error((e as Error).message) }
    finally { setRescanning(null) }
  }
  async function launch(a: AppState, webMode = false) {
    if (a.status==='needs-relaunch' && !window.confirm(`This will close ${a.name}. Unsaved drafts may be lost. Relaunch with Livery?`)) return
    try { await api(`/api/platforms/${a.id}/launch`,'POST',{confirm:true,restart:a.status==='needs-relaunch',webMode}); toast(`Opening ${a.name}`); await s.refresh() }
    catch(e) { toast.error((e as Error).message) }
  }

  return (
    <div className="flex flex-col pb-8">
      <PageHeader eyebrow="Apps" title="Found on this PC."
        right={<Button variant="outline" className="h-10 rounded-xl" onClick={async () => { try { await api("/api/platforms/rescan","POST",{}); await s.refresh() } catch(e) { toast.error((e as Error).message) } }}><RefreshCw /> Rescan all</Button>}>
        Each app gets the global theme unless you give it its own. Hover a name to see what gets themed.
      </PageHeader>
      <div className="px-8">
        <div className="glass-flat overflow-hidden rounded-2xl">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="w-[260px] pl-5">App</TableHead><TableHead>Connection</TableHead><TableHead>Status</TableHead><TableHead>Theme</TableHead><TableHead className="pr-5 text-right">On</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {s.apps.map((a) => (
                <TableRow key={a.id} className="h-16">
                  <TableCell className="pl-5"><div className="flex items-center gap-3"><BrandLogo id={a.id} size={18} tile dim={a.status !== "styled"} /><Surfaces app={a} /></div></TableCell>
                  <TableCell className="font-mono text-[11px] text-white/55">{a.via}</TableCell>
                  <TableCell>
                    {a.status === "scanning"
                      ? <span className="flex items-center gap-2 text-[12px] text-white/70"><Orbit size={16} color="#F5D30A" /> Scanning</span>
                      : a.status === "styled" ? <Badge className="bg-[#F5D30A] text-black">{a.surfaces} surfaces</Badge>
                        : a.status === "paused" ? <Badge variant="outline">Paused</Badge>
                          : <button onClick={()=>launch(a)}><Badge variant="outline" className="text-white/65">{a.id === "claude" || a.status === "native-only" ? `Open installed ${a.name}` : a.status === "needs-relaunch" ? "Relaunch with Livery" : a.status === "installed" ? "Installed · Open" : "Open Glass window"}</Badge></button>}
                  </TableCell>
                  <TableCell>
                    {(a.id === "claude" || a.status === "native-only") && <div className="mb-2 text-[11px] text-white/55">Native theming unavailable{a.id === "claude" && <> · <button className="underline" onClick={()=>launch(a,true)}>Open web Glass window</button></>}</div>}
                    <Select disabled={a.status === "native-only"} value={a.theme} onValueChange={(v) => set(a.id, { theme: v })}>
                      <SelectTrigger size="sm" className="w-[170px]"><SelectValue /></SelectTrigger>
                      <SelectContent><SelectItem value="global">Global theme</SelectItem>{THEMES.map((t) => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}</SelectContent>
                    </Select>
                  </TableCell>
                  <TableCell className="pr-5">
                    <div className="flex items-center justify-end gap-2">
                      <Button size="icon" variant="ghost" aria-label={`Rescan ${a.name}`} disabled={rescanning === a.id} onClick={() => rescan(a)}><RefreshCw /></Button>
                      <Switch aria-label={`Style ${a.name}`} disabled={a.status === "native-only"} checked={a.status !== "paused" && a.status !== "native-only"} onCheckedChange={(on) => set(a.id, { status: on ? (a.surfaces ? "styled" : "not-running") : "paused" })} />
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>
    </div>
  )
}
