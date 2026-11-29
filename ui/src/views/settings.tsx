import { useEffect, useState, type ReactNode } from "react"
import { invoke, isTauri } from "@tauri-apps/api/core"
import { toast } from "sonner"
import { api } from "@/lib/engine"
import { useStore, type Settings } from "@/store"
import { Switch } from "@/components/ui/switch"
import { Label } from "@/components/ui/label"
import { Button } from "@/components/ui/button"
import { Kbd, KbdGroup } from "@/components/ui/kbd"
import { WeConnectButton, WeConnectedChip } from "@/components/we-connect"
import { TermsDialog } from "@/components/welcome"
import { PageHeader, Panel } from "./common"

function Toggle({ id, title, desc, on, change }: { id: string; title: string; desc: string; on: boolean; change: (on: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-6 py-3">
      <div className="flex flex-col gap-0.5"><Label htmlFor={id} className="text-[14px]">{title}</Label><span className="text-[12px] text-dim">{desc}</span></div>
      <Switch id={id} checked={on} onCheckedChange={change} />
    </div>
  )
}

function Row({ title, desc, children }: { title: string; desc?: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-6 py-3">
      <div className="flex flex-col gap-0.5"><span className="text-[14px] font-medium">{title}</span>{desc && <span className="text-[12px] text-dim">{desc}</span>}</div>
      <div className="flex shrink-0 items-center gap-2">{children}</div>
    </div>
  )
}

const Rows = ({ children }: { children: ReactNode }) => <div className="-my-3 flex flex-col divide-y divide-line">{children}</div>

/** Settings, grouped: Startup, Apps, Wallpapers, Corner panel, Privacy, About. */
export function SettingsView() {
  const s = useStore()
  const [autostart, setAutostart] = useState(s.settings.startWithWindows !== false)
  const [pair, setPair] = useState("")
  const [terms, setTerms] = useState(false)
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
  const weCount = s.backgrounds.filter((b) => b.group === "we").length
  const pairing = async () => {
    try { const r = await api("/api/extension/key"); setPair(`${r.port}:${r.key}`) }
    catch (e) { toast.error(`Could not get a pairing code: ${(e as Error).message}`) }
  }

  return (
    <>
      <PageHeader title="Settings" right={<Button className="lv-edge-hover h-9 rounded-[8px] px-4 font-semibold" onClick={check}>Check for updates</Button>}>
        How Livery starts, runs and treats your privacy. Changes save on their own.
      </PageHeader>
      <div className="grid grid-cols-1 gap-4 @4xl:grid-cols-2">
        <Panel title="Startup" desc="When Livery opens and what closing the window does.">
          <Rows>
            <Toggle on={autostart} change={startup} id="boot" title="Start with Windows" desc="Opens quietly in the tray when you sign in." />
            <Toggle on={on("keepRunning")} change={setting("keepRunning")} id="tray" title="Keep running when closed" desc="Closing the window hides it. Quit from the tray menu." />
          </Rows>
        </Panel>

        <Panel title="Apps" desc="How Livery treats your AI apps.">
          <Rows>
            <Toggle on={s.config.enabled} change={(enabled) => s.patch({ enabled })} id="all-apps" title="Theme my AI apps" desc="Turn off to show every app the way it normally looks." />
            <Toggle on={on("pauseHidden")} change={setting("pauseHidden")} id="pause" title="Pause when an app is hidden" desc="Stops videos and animations in minimised apps." />
            <Toggle on={on("batterySaver")} change={setting("batterySaver")} id="battery" title="Battery saver" desc="On battery, videos show as still pictures." />
          </Rows>
        </Panel>

        <Panel title="Wallpapers" desc="Wallpaper Engine and moving wallpapers.">
          <Rows>
            <Row title="Wallpaper Engine" desc={s.weConnected ? "Connected. Your library shows on the Wallpapers page." : "Use your Wallpaper Engine library behind your AI apps."}>
              {s.weConnected ? <WeConnectedChip count={weCount} /> : <WeConnectButton size="sm" />}
            </Row>
            <Toggle on={on("watchWorkshop")} change={setting("watchWorkshop")} id="we-watch" title="Add new wallpapers automatically" desc="New Workshop downloads show up on their own." />
            <Toggle on={on("weAutoDiscover")} change={setting("weAutoDiscover")} id="we-find" title="Find Wallpaper Engine automatically" desc="Looks in your Steam libraries." />
            <Toggle on={s.config.motion} change={(motion) => s.patch({ motion })} id="motion" title="Animations" desc="Moving wallpapers and Livery's own small animations." />
          </Rows>
        </Panel>

        <Panel title="Corner panel" desc="Quick controls inside your AI apps.">
          <Rows>
            <Toggle on={s.config.orb} change={(orb) => s.patch({ orb })} id="orb" title="Show the Livery button in AI apps" desc="A small button in the corner that opens the theme and wallpaper controls." />
            <Row title="Open the corner panel" desc="From any supported AI app."><KbdGroup>{["Ctrl", "Alt", "Space"].map((k) => <Kbd key={k}>{k}</Kbd>)}</KbdGroup></Row>
            <Row title="Browser companion" desc="Theme Claude and other AI sites in Edge or Chrome with Livery Companion.">
              <Button size="sm" variant="outline" className="rounded-[8px]" onClick={pairing}>Show pairing code</Button>
            </Row>
          </Rows>
          {pair && <div className="flex flex-col gap-1"><code className="break-all text-xs select-all">{pair}</code><p className="text-xs text-dim">Paste this code into Livery Companion. Keep it private.</p></div>}
        </Panel>

        <Panel title="Privacy" desc="What Livery shares, in plain words.">
          <p className="text-[12.5px] leading-relaxed text-dim">Livery never reads, stores or sends your chats, prompts, API keys, passwords or subscription details. It never changes your apps' files.</p>
          <Rows>
            <Toggle on={s.telemetry} change={s.setTelemetry} id="telemetry" title="Share anonymous usage stats" desc={"An install ID, the app version and a daily “active” ping. No personal data."} />
            <Row title="Terms of use" desc={s.termsAccepted ? `Accepted ${new Date(s.termsAccepted).toLocaleDateString()}` : undefined}>
              <Button size="sm" variant="outline" className="rounded-[8px]" onClick={() => setTerms(true)}>Read</Button>
            </Row>
          </Rows>
        </Panel>

        <Panel title="About" desc="Version, updates and quitting.">
          <Rows>
            <Row title="Livery" desc={s.version ? `Version ${s.version}` : "Version unknown"}>
              <Button size="sm" variant="outline" className="rounded-[8px]" onClick={check}>Check for updates</Button>
            </Row>
            <Toggle on={on("autoUpdate")} change={setting("autoUpdate")} id="updates" title="Install updates automatically" desc="Only signed Livery releases." />
            <Row title="Quit Livery" desc="Stops theming until you open Livery again. Shortcut: Ctrl+Q.">
              <Button size="sm" variant="destructive" className="rounded-[8px]" onClick={() => void invoke("quit_app").catch(() => {})}>Quit</Button>
            </Row>
          </Rows>
        </Panel>
      </div>
      {terms && <TermsDialog onClose={() => setTerms(false)} />}
    </>
  )
}
