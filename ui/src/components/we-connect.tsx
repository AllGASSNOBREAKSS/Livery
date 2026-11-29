import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import { createPortal } from "react-dom"
import { openUrl } from "@tauri-apps/plugin-opener"
import { Check, Link2, Search } from "lucide-react"
import { api, statusOf } from "@/lib/engine"
import { useStore } from "@/store"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

type WeStage = "search" | "fetch" | "found" | "done" | "missing" | "error"

const STEPS: WeStage[] = ["search", "fetch", "found", "done"]

/** The headline for each stage. Tests and screenshots read these exact strings. */
function stageText(stage: WeStage, count: number, error = "") {
  switch (stage) {
    case "search": return "Searching for Wallpaper Engine…"
    case "fetch": return "Fetching your wallpapers…"
    case "found": return `Found ${count} ${count === 1 ? "wallpaper" : "wallpapers"}`
    case "done": return "Connected"
    case "missing": return "Wallpaper Engine wasn't found"
    default: return error ? `Couldn't connect: ${error}` : "Couldn't connect"
  }
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

/**
 * Asks the engine to connect Wallpaper Engine. Uses POST /api/we/connect, and on engines that don't have it
 * yet (404) falls back to a rescan (POST /api/we/rescan, then /api/we/scan) or just reads GET /api/we.
 */
async function connectEngine(): Promise<{ installed: boolean; count: number }> {
  try {
    const r = await api("/api/we/connect", "POST", {})
    return { installed: r.installed !== false, count: Number(r.count) || 0 }
  } catch (e) { if (statusOf(e) !== 404) throw e }
  let view: any = null
  for (const [path, method] of [["/api/we/rescan", "POST"], ["/api/we/scan", "POST"], ["/api/we", "GET"]] as const) {
    try { view = await api(path, method, method === "POST" ? {} : undefined); break }
    catch (e) { if (statusOf(e) !== 404) throw e }
  }
  const ready = Number(view?.stats?.ready)
  return { installed: !!view?.installed, count: Number.isFinite(ready) ? ready : (view?.items || []).filter((i: any) => i.ok !== false).length }
}

/** Staged loader: Searching → Fetching → Found N → Connected, each with a minimum time on screen. */
function ConnectDialog({ onClose }: { onClose: () => void }) {
  const s = useStore()
  const [stage, setStage] = useState<WeStage>("search")
  const [count, setCount] = useState(0)
  const [error, setError] = useState("")
  const [run, setRun] = useState(0)
  const alive = useRef(true)
  const sref = useRef(s)
  useEffect(() => { sref.current = s })
  useEffect(() => {
    alive.current = true
    const go = async () => {
      setStage("search"); setError("")
      try {
        const [r] = await Promise.all([connectEngine(), wait(900)])
        if (!alive.current) return
        setStage("fetch")
        await Promise.all([sref.current.refresh(), wait(800)])
        if (!alive.current) return
        if (!r.installed) { setStage("missing"); return }
        setCount(r.count); setStage("found")
        await wait(1000)
        if (!alive.current) return
        setStage("done")
        sref.current.markWeConnected()
        sref.current.pushActivity([{ app: "we", text: `Wallpaper Engine connected · ${r.count} ${r.count === 1 ? "wallpaper" : "wallpapers"}` }])
      } catch (e) { if (alive.current) { setError((e as Error).message); setStage("error") } }
    }
    void go()
    return () => { alive.current = false }
  }, [run])
  const reached = STEPS.indexOf(stage)
  const busy = stage === "search" || stage === "fetch"
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-[rgba(18,19,22,.45)]" data-testid="we-connect">
      <section role="dialog" aria-modal="true" aria-label="Connect Wallpaper Engine"
        className="lv-rise lv-edge flex w-[440px] max-w-[90vw] flex-col items-center gap-5 rounded-[18px] bg-surface p-8 text-center ring-1 ring-line">
        <span className="relative grid size-16 place-items-center">
          {busy && <span aria-hidden className="lv-ring absolute inset-0 rounded-full border-[3px] border-line border-t-hot" />}
          <span className={cn("grid size-12 place-items-center rounded-full", stage === "done" || stage === "found" ? "bg-hot text-on-hot" : stage === "missing" || stage === "error" ? "bg-raised text-warn" : "bg-raised text-ink")}>
            {stage === "done" ? <Check className="size-6" /> : stage === "found" ? <Link2 className="size-5" /> : <Search className="size-5" />}
          </span>
        </span>
        <div className="flex flex-col gap-1">
          <h2 key={stage} className="lv-rise text-[18px] font-semibold" role="status" aria-live="polite" data-testid="we-stage">{stageText(stage, count, error)}</h2>
          <p className="text-[12.5px] text-dim">
            {stage === "missing" ? "Install Wallpaper Engine from Steam and subscribe to a few wallpapers, then try again."
              : stage === "error" ? "Check that Livery is running, then try again."
              : stage === "done" ? "New Workshop wallpapers show up on their own from now on."
              : "Livery looks in your Steam libraries. Nothing is uploaded."}
          </p>
        </div>
        <ol aria-label="Progress" className="flex w-full flex-col gap-1.5 text-left text-[12.5px]">
          {STEPS.map((st, i) => {
            const done = reached > i || stage === "done", now = reached === i && stage !== "done"
            if (reached < i && stage !== "done") return null
            return (
              <li key={st} className={cn("lv-rise flex items-center gap-2.5 rounded-[8px] px-3 py-2 ring-1 ring-line", done ? "bg-raised" : "bg-surface")}>
                <span className={cn("grid size-4 shrink-0 place-items-center rounded-full", done ? "bg-ok text-white" : "bg-line")}>
                  {done ? <Check className="size-2.5" /> : now && <span className="lv-dot size-1.5 rounded-full bg-ink" />}
                </span>
                <span className={done ? "text-ink" : "text-dim"}>{stageText(st, count)}</span>
              </li>
            )
          })}
        </ol>
        <div className="flex gap-2">
          {(stage === "missing" || stage === "error") && <>
            <Button variant="outline" className="rounded-[8px]" onClick={onClose}>Not now</Button>
            {stage === "missing" && <Button variant="outline" className="rounded-[8px]" onClick={() => void openUrl("steam://url/SteamWorkshopPage/431960").catch(() => {})}>Open Steam Workshop</Button>}
            <Button className="rounded-[8px] font-semibold" onClick={() => setRun((n) => n + 1)}>Try again</Button>
          </>}
          {stage === "done" && <Button className="rounded-[8px] px-6 font-semibold" onClick={onClose} autoFocus>Done</Button>}
        </div>
      </section>
    </div>
  )
}

// The loader lives above the pages (WeConnectHost in App), not inside the button: connecting flips
// `weConnected`, which removes the button, and the loader must keep running through "Connected".
let openNow = false
const listeners = new Set<() => void>()
const setOpen = (v: boolean) => { openNow = v; for (const l of listeners) l() }
const subscribeOpen = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }

/** Mount once (App). Renders the staged loader over everything while a connect is running. */
export function WeConnectHost() {
  const open = useSyncExternalStore(subscribeOpen, () => openNow)
  return open ? createPortal(<ConnectDialog onClose={() => setOpen(false)} />, document.body) : null
}

/** "Connect Wallpaper Engine" button that opens the staged loader. */
export function WeConnectButton({ className, size }: { className?: string; size?: "sm" | "default" }) {
  return <Button size={size} className={cn("lv-edge-hover rounded-[8px] font-semibold", className)} onClick={() => setOpen(true)}><Link2 /> Connect Wallpaper Engine</Button>
}

/** "Connected · N" chip once Wallpaper Engine is connected. */
export function WeConnectedChip({ count }: { count: number }) {
  return (
    <span className="flex items-center gap-1.5 rounded-full bg-[color-mix(in_srgb,var(--lv-ok)_14%,transparent)] px-2.5 py-1 text-[12px] font-medium text-ok ring-1 ring-[color-mix(in_srgb,var(--lv-ok)_35%,transparent)]" data-testid="we-connected">
      <span aria-hidden className="size-1.5 rounded-full bg-ok" />Connected · {count}
    </span>
  )
}
