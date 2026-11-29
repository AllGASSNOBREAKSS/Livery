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
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { Mark } from "@/components/marks"
import { LOOKS, LOOK_IDS, isLook } from "@/lib/looks"
import { cn } from "@/lib/utils"
import { PageHeader, Panel } from "./common"

/** Settings → Appearance → App look. Applies at once and is remembered. */
function AppLook() {
  const s = useStore()
  return (
    <div className="flex flex-col gap-2">
      <span id="app-look-label" className="text-[14px] font-medium">App look</span>
      <span className="text-[12px] text-dim">Changes how Livery itself looks. Your AI apps keep their themes.</span>
      <ToggleGroup type="single" aria-labelledby="app-look-label" value={s.look} onValueChange={(v) => { if (isLook(v)) s.setLook(v) }}
        className="mt-2 grid w-full grid-cols-3 gap-2" spacing={2}>
        {LOOK_IDS.map((id) => {
          const l = LOOKS[id], on = s.look === id
          return (
            <ToggleGroupItem key={id} value={id} aria-label={l.name}
              className={cn("flex h-auto min-h-[112px] w-full flex-col items-start justify-start gap-2 rounded-[var(--lv-radius)] p-3 text-left ring-1 data-[state=on]:bg-raised", on ? "ring-2 ring-hot" : "ring-line")}>
              <span className="flex w-full items-center gap-2 rounded-[6px] p-2" style={{ background: l.tok.canvas, color: l.tok.text, fontFamily: l.font }}>
                <Mark id={l.mark} size={22} ink={l.tok.text} hot={l.tok.accent} />
                <span className="text-[14px]" style={l.display}>Livery</span>
                <span className="ml-auto flex gap-1">{[l.tok.surface, l.tok.accent, l.tok.ok].map((c) => <span key={c} className="size-2.5 rounded-full" style={{ background: c, boxShadow: `inset 0 0 0 1px ${l.tok.line}` }} />)}</span>
              </span>
              <span className="text-[13px] font-semibold">{l.name}{id === "paddock" && <span className="ml-1.5 text-[11px] font-normal text-dim">Default</span>}</span>
              <span className="text-[11.5px] leading-snug font-normal whitespace-normal text-dim">{l.blurb}</span>
            </ToggleGroupItem>
          )
        })}
      </ToggleGroup>
    </div>
  )
}

function Toggle({ id, title, desc, on, change }: { id: string; title: string; desc: string; on: boolean; change: (on: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-6 py-3">
      <div className="flex flex-col gap-0.5"><Label htmlFor={id} className="text-[14px]">{title}</Label><span className="text-[12px] text-dim">{desc}</span></div>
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
    catch (e) { toast.error(`Could not check for updates: ${e}. Check your connection and try again.`) }
  }

  return (
    <>
      <PageHeader title="Settings" right={<Button className="h-9 rounded-[6px] px-4 font-semibold" onClick={check}>Check for updates</Button>}>
        How Livery looks, starts and runs.
      </PageHeader>
      <div className="grid grid-cols-1 gap-4 @4xl:grid-cols-2">
        <Panel title="Appearance" className="@4xl:col-span-2">
          <AppLook />
        </Panel>
        <Panel title="Startup">
          <div className="flex flex-col divide-y divide-line">
            <Toggle on={autostart} change={startup} id="boot" title="Start with Windows" desc="Opens quietly in the tray when you sign in." />
            <Toggle on={on("keepRunning")} change={setting("keepRunning")} id="tray" title="Keep running when closed" desc="Closing the window hides it. Quit from the tray menu." />
            <Toggle on={on("autoUpdate")} change={setting("autoUpdate")} id="updates" title="Install updates automatically" desc="Only signed Livery releases." />
          </div>
        </Panel>
        <Panel title="Look and feel">
          <div className="flex flex-col divide-y divide-line">
            <Toggle on={s.config.orb} change={(orb) => s.patch({ orb })} id="orb" title="Show the Livery button in AI apps" desc="A small button in the corner that opens quick controls." />
            <Toggle on={s.config.motion} change={(motion) => s.patch({ motion })} id="motion" title="Animations" desc="Moving wallpapers and small animations." />
          </div>
        </Panel>
        <Panel title="Battery and speed">
          <div className="flex flex-col divide-y divide-line">
            <Toggle on={on("pauseHidden")} change={setting("pauseHidden")} id="pause" title="Pause when an app is hidden" desc="Stops videos and animations in minimised apps." />
            <Toggle on={on("batterySaver")} change={setting("batterySaver")} id="battery" title="Battery saver" desc="On battery, videos show as still pictures." />
          </div>
        </Panel>
        <Panel title="Wallpaper Engine">
          <div className="flex flex-col divide-y divide-line">
            <Toggle on={on("weAutoDiscover")} change={setting("weAutoDiscover")} id="we-find" title="Find Wallpaper Engine automatically" desc="Looks in your Steam libraries." />
            <Toggle on={on("watchWorkshop")} change={setting("watchWorkshop")} id="we-watch" title="Add new wallpapers automatically" desc="New Workshop downloads show up on their own." />
          </div>
        </Panel>
        <Panel title="Browser companion">
          <p className="text-[12.5px] leading-relaxed text-dim">Theme Claude and other AI sites in Edge or Chrome. Add Livery Companion to your browser, then paste the pairing code into it.</p>
          <Button variant="outline" className="self-start rounded-[6px]" onClick={async () => { try { const r = await api("/api/extension/key"); setPair(`${r.port}:${r.key}`) } catch (e) { toast.error(`Could not get a pairing code: ${(e as Error).message}`) } }}>Show pairing code</Button>
          {pair && <><code className="break-all text-xs select-all">{pair}</code><p className="text-xs text-dim">Paste this code into Livery Companion. Keep it private.</p></>}
        </Panel>
        <Panel title="Shortcuts">
          {[["Open quick controls", ["Ctrl", "Alt", "Space"]], ["Quit Livery", ["Ctrl", "Q"]]].map(([label, keys]) => (
            <div key={label as string} className="flex items-center justify-between text-[13px]">
              <span>{label as string}</span>
              <KbdGroup>{(keys as string[]).map((k) => <Kbd key={k}>{k}</Kbd>)}</KbdGroup>
            </div>
          ))}
        </Panel>
        <Panel title="Safety" className="@4xl:col-span-2">
          <p className="text-[13px] leading-relaxed text-dim">Livery never changes your apps' files. Everything is applied while they run and goes away the moment you turn it off.</p>
          <Separator />
          <div className="flex gap-2">
            <Button variant="outline" className="rounded-[6px]" onClick={() => { s.patch({ enabled: false }); toast("Livery is off on all apps") }}>Turn off on all apps</Button>
            <Button variant="destructive" className="rounded-[6px]" onClick={() => void invoke("quit_app").catch(() => {})}>Quit Livery</Button>
          </div>
        </Panel>
      </div>
    </>
  )
}
