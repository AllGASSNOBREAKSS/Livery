import { useEffect, useState } from "react"
import { invoke, isTauri } from "@tauri-apps/api/core"
import { toast } from "sonner"
import { api } from "@/lib/engine"
import { useStore, type Settings } from "@/store"
import { Switch } from "@/components/ui/switch"
import { Label } from "@/components/ui/label"
import { Separator } from "@/components/ui/separator"
import { Button } from "@/components/ui/button"
import { Kbd, KbdGroup } from "@/components/ui/kbd"
import { PageHeader, Panel } from "./common"

function Toggle({ id, title, desc, on, change }: { id: string; title: string; desc: string; on: boolean; change: (on: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-6 py-3">
      <div className="flex flex-col gap-0.5"><Label htmlFor={id} className="text-[14px]">{title}</Label><span className="text-[12px] text-white/50">{desc}</span></div>
      <Switch id={id} checked={on} onCheckedChange={change} />
    </div>
  )
}

export function SettingsView() {
  const s = useStore()
  const [autostart, setAutostart] = useState(s.settings.startWithWindows !== false)
  const [pair, setPair] = useState("")
  useEffect(() => { if (isTauri()) void invoke<boolean>("get_autostart").then(setAutostart).catch(() => {}) }, [])
  const on = (k: keyof Settings) => s.settings[k] !== false
  const setting = (k: keyof Settings) => (v: boolean) => s.patch({ settings: { [k]: v } })
  const startup = async (enabled: boolean) => {
    try { if (!isTauri()) throw Error("Open the installed Livery app to change this"); await invoke("set_autostart", { enabled }); setAutostart(enabled); setting("startWithWindows")(enabled) }
    catch (e) { toast.error(String((e as Error).message || e)) }
  }
  const check = async () => {
    try { const r = await invoke<any>("check_update"); toast(r.available ? `Update ${r.version} available${r.downloaded ? " · installs when you quit" : ""}` : "Livery is up to date") }
    catch (e) { toast.error(`Could not check for updates: ${e}`) }
  }

  return (
    <div className="flex flex-col pb-8">
      <PageHeader eyebrow="Settings" title="How Livery runs." />
      <div className="grid grid-cols-2 gap-4 px-8">
        <Panel title="Startup">
          <div className="flex flex-col divide-y divide-white/8">
            <Toggle on={autostart} change={startup} id="boot" title="Start with Windows" desc="Opens quietly in the tray when you sign in." />
            <Toggle on={on("keepRunning")} change={setting("keepRunning")} id="tray" title="Keep running when closed" desc="Closing the window hides it. Quit from the tray menu." />
            <Toggle on={on("autoUpdate")} change={setting("autoUpdate")} id="updates" title="Install updates automatically" desc="Only signed Livery releases." />
          </div>
          <Button variant="outline" className="rounded-xl" onClick={check}>Check for updates</Button>
        </Panel>
        <Panel title="Look and feel">
          <div className="flex flex-col divide-y divide-white/8">
            <Toggle on={s.config.orb} change={(orb) => s.patch({ orb })} id="orb" title="Show the Livery button in AI apps" desc="A small button in the corner that opens quick controls." />
            <Toggle on={s.config.motion} change={(motion) => s.patch({ motion })} id="motion" title="Animations" desc="Moving wallpapers and small animations." />
          </div>
        </Panel>
        <Panel title="Battery and speed">
          <div className="flex flex-col divide-y divide-white/8">
            <Toggle on={on("pauseHidden")} change={setting("pauseHidden")} id="pause" title="Pause when an app is hidden" desc="Stops videos and animations in minimised apps." />
            <Toggle on={on("batterySaver")} change={setting("batterySaver")} id="battery" title="Battery saver" desc="On battery, videos show as still pictures." />
          </div>
        </Panel>
        <Panel title="Wallpaper Engine">
          <div className="flex flex-col divide-y divide-white/8">
            <Toggle on={on("weAutoDiscover")} change={setting("weAutoDiscover")} id="we-find" title="Find Wallpaper Engine automatically" desc="Looks in your Steam libraries." />
            <Toggle on={on("watchWorkshop")} change={setting("watchWorkshop")} id="we-watch" title="Add new wallpapers automatically" desc="New Workshop downloads show up on their own." />
          </div>
        </Panel>
        <Panel title="Browser companion">
          <Button variant="outline" className="rounded-xl" onClick={async () => { try { const r = await api("/api/extension/key"); setPair(`${r.port}:${r.key}`) } catch (e) { toast.error((e as Error).message) } }}>Show pairing code</Button>
          {pair && <><code className="break-all text-xs select-all">{pair}</code><p className="text-xs text-white/50">Paste this code into Livery Companion. Keep it private.</p></>}
        </Panel>
        <Panel title="Shortcuts">
          {[["Open quick controls", ["Ctrl", "Alt", "Space"]], ["Quit Livery", ["Ctrl", "Q"]]].map(([label, keys]) => (
            <div key={label as string} className="flex items-center justify-between text-[13px]">
              <span className="text-white/75">{label as string}</span>
              <KbdGroup>{(keys as string[]).map((k) => <Kbd key={k}>{k}</Kbd>)}</KbdGroup>
            </div>
          ))}
        </Panel>
        <Panel title="Safety" className="col-span-2">
          <p className="text-[13px] leading-relaxed text-white/60">Livery never changes your apps' files. Everything is applied while they run and goes away the moment you turn it off.</p>
          <Separator />
          <div className="flex gap-2">
            <Button variant="outline" className="rounded-xl" onClick={() => { s.patch({ enabled: false }); toast("Livery is off on all apps") }}>Turn off on all apps</Button>
            <Button variant="destructive" className="rounded-xl" onClick={() => void invoke("quit_app").catch(() => {})}>Quit Livery</Button>
          </div>
        </Panel>
      </div>
    </div>
  )
}
