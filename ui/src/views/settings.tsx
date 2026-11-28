import { toast } from "sonner"
import { Switch } from "@/components/ui/switch"
import { Label } from "@/components/ui/label"
import { Separator } from "@/components/ui/separator"
import { Button } from "@/components/ui/button"
import { Kbd, KbdGroup } from "@/components/ui/kbd"
import { Progress } from "@/components/ui/progress"
import { PageHeader, Panel } from "./common"

function Toggle({ id, title, desc, on = true }: { id: string; title: string; desc: string; on?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-6 py-3">
      <div className="flex flex-col gap-0.5"><Label htmlFor={id} className="text-[14px]">{title}</Label><span className="text-[12px] text-white/50">{desc}</span></div>
      <Switch id={id} defaultChecked={on} />
    </div>
  )
}

export function SettingsView() {
  return (
    <div className="flex flex-col pb-8">
      <PageHeader eyebrow="Settings" title="Runs quietly in the tray." />
      <div className="grid grid-cols-2 gap-4 px-8">
        <Panel title="Startup and background">
          <div className="flex flex-col divide-y divide-white/8">
            <Toggle id="boot" title="Start with Windows" desc="Opens silently to the tray at sign-in." />
            <Toggle id="tray" title="Keep running when closed" desc="Closing the window hides it. Quit from the tray menu." />
            <Toggle id="updates" title="Install updates automatically" desc="Signed releases from GitHub only." />
            <Toggle id="orb" title="Show the corner mark in AI apps" desc="Bottom-right orb that opens the quick panel." />
          </div>
        </Panel>
        <Panel title="Performance guard">
          <div className="flex flex-col divide-y divide-white/8">
            <Toggle id="pause" title="Pause effects in hidden windows" desc="Stops animation and video when an app is minimised." />
            <Toggle id="battery" title="Battery saver" desc="On battery: no video wallpapers, blur capped at 12px." />
            <Toggle id="cap" title="Cap blur layers" desc="Never more than 3 blurred surfaces per app." />
          </div>
          <div className="flex flex-col gap-2">
            <div className="flex justify-between text-[12px]"><span className="text-white/60">CPU budget used</span><span className="font-mono">0.4 of 1%</span></div>
            <Progress value={40} />
          </div>
        </Panel>
        <Panel title="Shortcuts">
          {[["Open corner panel", ["Ctrl", "Alt", "Space"]], ["Command palette", ["Ctrl", "K"]], ["Toggle all themes off", ["Ctrl", "Alt", "0"]], ["Next theme", ["Ctrl", "Alt", "→"]]].map(([label, keys]) => (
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
            <Button variant="outline" className="rounded-xl" onClick={() => toast("All AI apps restored to their original look")}>Restore all apps</Button>
            <Button variant="destructive" className="rounded-xl">Quit completely</Button>
          </div>
        </Panel>
      </div>
    </div>
  )
}
