import { useEffect, useState } from "react"
import { invoke, isTauri } from "@tauri-apps/api/core"
import { api } from "@/lib/engine"
import { useStore } from "@/store"
import { toast } from "sonner"
import { Switch } from "@/components/ui/switch"
import { Label } from "@/components/ui/label"
import { Separator } from "@/components/ui/separator"
import { Button } from "@/components/ui/button"
import { Kbd, KbdGroup } from "@/components/ui/kbd"
import { Progress } from "@/components/ui/progress"
import { PageHeader, Panel } from "./common"

function Toggle({ id, title, desc, on = true, change }: { id: string; title: string; desc: string; on?: boolean; change?: (on: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-6 py-3">
      <div className="flex flex-col gap-0.5"><Label htmlFor={id} className="text-[14px]">{title}</Label><span className="text-[12px] text-white/50">{desc}</span></div>
      <Switch id={id} checked={on} onCheckedChange={change} disabled={!change} />
    </div>
  )
}

export function SettingsView() {
  const s=useStore()
  const [autostart,setAutostart]=useState(false)
  const [pair,setPair]=useState("")
  const [details,setDetails]=useState(false)
  useEffect(()=>{ if(isTauri()) void invoke<boolean>('get_autostart').then(setAutostart) },[])
  const setting=(k:string)=>(v:boolean)=>s.patch({settings:{[k]:v}})
  const startup=async(enabled:boolean)=>{ try { if(!isTauri()) throw Error('Open the installed Livery app to change startup'); await invoke('set_autostart',{enabled}); setAutostart(enabled); setting('startWithWindows')(enabled) } catch(e) { toast.error(String(e)) } }
  const check=async()=>{ try { const r=await invoke<any>('check_update'); toast(r.available ? `Update ${r.version} available${r.downloaded ? ' · installs on quit' : ''}` : 'Livery is up to date') } catch(e) { toast.error(`Update check failed: ${e}`) } }

  return (
    <div className="flex flex-col pb-8">
      <PageHeader eyebrow="Settings" title="Runs quietly in the tray." />
      <div className="grid grid-cols-2 gap-4 px-8">
        <Panel title="Startup and background">
          <div className="flex flex-col divide-y divide-white/8">
            <Toggle on={autostart} change={startup} id="boot" title="Start with Windows" desc="Opens silently to the tray at sign-in." />
            <Toggle on={s.settings.keepRunning !== false} change={setting('keepRunning')} id="tray" title="Keep running when closed" desc="Closing the window hides it. Quit from the tray menu." />
            <Toggle on={s.settings.autoUpdate !== false} change={setting('autoUpdate')} id="updates" title="Install updates automatically" desc="Signed releases from GitHub only." />
            <Toggle on={s.orb} change={(orb)=>s.patch({orb})} id="orb" title="Show the corner mark in AI apps" desc="Bottom-right orb that opens the quick panel." />
          </div>
        </Panel>
        <Panel title="Performance guard">
          <Toggle id="full-motion" title="Full genie animation" desc="Expand from the corner mark and funnel back into it, even when Windows reduces motion." on={!!s.settings.fullMotion} change={setting('fullMotion')} />
          <div className="flex flex-col divide-y divide-white/8">
            <Toggle on={s.settings.pauseHidden !== false} change={setting('pauseHidden')} id="pause" title="Pause effects in hidden windows" desc="Stops animation and video when an app is minimised." />
            <Toggle on={s.settings.batterySaver !== false} change={setting('batterySaver')} id="battery" title="Battery saver" desc="On battery: no video wallpapers, blur capped at 12px." />
            <Toggle id="cap" title="Cap blur layers" desc="Never more than 3 blurred surfaces per app." />
          </div>
          <div className="flex flex-col gap-2">
            <div className="flex justify-between text-[12px]"><span className="text-white/60">CPU budget used</span><span className="font-mono">{s.perf?.engine?.cpu ?? "—"} of 1%</span></div>
            <Progress value={(s.perf?.engine?.cpu || 0)*100} />
            <Button variant="outline" onClick={()=>setDetails(!details)}>Performance details</Button>
            {details && <pre className="max-h-64 overflow-auto text-[11px]">{JSON.stringify(s.perf,null,2)}</pre>}
          </div>
        </Panel>
        <Panel title="Updates and browser pairing">
          <Button variant="outline" onClick={check}>Check for updates</Button>
          <Button variant="outline" onClick={async()=>{ try { const r=await api('/api/extension/key'); setPair(`${r.port}:${r.key}`) } catch(e) { toast.error((e as Error).message) } }}>Show Companion pairing code</Button>
          {pair && <><code className="break-all select-all text-xs">{pair}</code><p className="text-xs text-white/50">Paste this code into Livery Companion. Keep it private; it grants access to your local themes.</p></>}
        </Panel>
        <Panel title="Shortcuts">
          {[["Open corner panel", ["Ctrl", "Alt", "Space"]], ["Command palette", ["Ctrl", "K"]], ["Quit Livery", ["Ctrl", "Q"]]].map(([label, keys]) => (
            <div key={label as string} className="flex items-center justify-between text-[13px]">
              <span className="text-white/75">{label as string}</span>
              <KbdGroup>{(keys as string[]).map((k) => <Kbd key={k}>{k}</Kbd>)}</KbdGroup>
            </div>
          ))}
        </Panel>
        <Panel title="Safety">
          <p className="text-[13px] leading-relaxed text-white/60">Never edits app files, app.asar or signed binaries. Everything is applied at runtime and undone the moment you turn it off.</p>
          <Separator />
          <div className="flex gap-2">
            <Button variant="outline" className="rounded-xl" onClick={() => { s.patch({enabled:false}); toast("Livery paused on all apps") }}>Restore all apps</Button>
            <Button variant="destructive" className="rounded-xl" onClick={()=>void invoke("quit_app")}>Quit completely</Button>
          </div>
        </Panel>
      </div>
    </div>
  )
}
