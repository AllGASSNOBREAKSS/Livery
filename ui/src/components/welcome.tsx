import { useState, type ReactNode } from "react"
import { createPortal } from "react-dom"
import { invoke, isTauri } from "@tauri-apps/api/core"
import { toast } from "sonner"
import { useStore } from "@/store"
import { Button } from "@/components/ui/button"
import { Wordmark } from "@/components/wordmark"
import { cn } from "@/lib/utils"

function Dialog({ label, children, className, testid }: { label: string; children: ReactNode; className?: string; testid: string }) {
  // Portalled to <body>, so a dialog opened from a page is never clipped by the page's scroller.
  return createPortal(
    <div className="fixed inset-0 z-50 grid place-items-center bg-[rgba(18,19,22,.5)]" data-testid={testid}>
      <section role="dialog" aria-modal="true" aria-label={label}
        className={cn("lv-rise lv-edge flex max-h-[88vh] w-[580px] max-w-[92vw] flex-col gap-5 rounded-[18px] bg-surface p-8 ring-1 ring-line", className)}>
        {children}
      </section>
    </div>,
    document.body,
  )
}

const STEPS = [
  ["Pick a theme", "On the Themes page. One click restyles every supported AI app."],
  ["Choose a wallpaper", "Your own pictures, a built-in one, or your Wallpaper Engine library."],
  ["Open your AI apps", "Livery themes them as they open. Turn any app off on the Apps page."],
]

/** The Terms of use, in plain words. Shown once on first run (Accept / Quit) and from Settings → Privacy. */
export function TermsText() {
  const parts: [string, string][] = [
    ["What Livery does", "Livery only changes how supported apps look on this PC, while they run. It doesn't change their files, and turning Livery off puts them back the way they were."],
    ["What Livery never touches", "Livery never reads, stores or sends your chats, prompts, API keys, passwords or subscription details."],
    ["Anonymous usage stats", "To count how many people use Livery, it sends an install ID (a random number made on this PC), the app version and a daily \"active\" ping. No personal data and nothing from your apps. You can turn this off at any time in Settings → Privacy."],
    ["No warranty", "Livery is provided \"as is\", without warranty of any kind. You use it at your own risk, and its owner isn't liable for any loss or damage that comes from using it."],
    ["Who owns Livery", "Livery, its name, logo and code belong to the owner of the software. You may use it on your own PCs. You may not sell, copy or redistribute it without the owner's permission."],
  ]
  return (
    <div className="-mx-1 flex min-h-0 flex-col gap-3.5 overflow-y-auto px-1 text-[13px] leading-relaxed" data-testid="terms-text">
      {parts.map(([h, p]) => (
        <section key={h} className="flex flex-col gap-0.5">
          <h3 className="text-[13.5px] font-semibold">{h}</h3>
          <p className="text-dim">{p}</p>
        </section>
      ))}
    </div>
  )
}

/** Read-only Terms of use (Settings → Privacy). */
export function TermsDialog({ onClose }: { onClose: () => void }) {
  return (
    <Dialog label="Terms of use" testid="terms-read">
      <h2 className="text-[22px] font-semibold">Terms of use</h2>
      <TermsText />
      <Button className="self-end rounded-[8px] px-6 font-semibold" onClick={onClose} autoFocus>Close</Button>
    </Dialog>
  )
}

/**
 * First run: a Welcome dialog (what Livery does, three steps), then the Terms of use, which must be accepted.
 * Accepting saves `firstRunDone`, `termsAccepted` and `telemetry` (engine and a local copy), so neither
 * dialog shows again. A PC that finished the Welcome on an older Livery sees only the Terms.
 */
export function Welcome() {
  const s = useStore()
  const [step, setStep] = useState<"welcome" | "terms">(s.firstRunDone ? "terms" : "welcome")
  if (!s.online || s.termsAccepted) return null
  const shown = s.firstRunDone && step === "welcome" ? "terms" : step

  if (shown === "welcome") return (
    <Dialog label="Welcome to Livery" testid="welcome">
      <Wordmark size={30} />
      <div className="flex flex-col gap-1.5">
        <h2 className="text-[24px] leading-tight font-semibold">Welcome to Livery</h2>
        <p className="text-[13.5px] leading-relaxed text-dim">Livery gives your AI apps, like ChatGPT, Codex, Cursor and Antigravity, a new look: a theme for their panels and a wallpaper behind your chats. It only changes how they look on this PC.</p>
      </div>
      <ol className="flex flex-col gap-2.5">
        {STEPS.map(([t, d], i) => (
          <li key={t} className="lv-rise flex items-start gap-3 rounded-[12px] bg-raised p-3.5 ring-1 ring-line" style={{ animationDelay: `${120 + i * 90}ms` }}>
            <span className="grid size-7 shrink-0 place-items-center rounded-full bg-hot text-[13px] font-semibold text-on-hot">{i + 1}</span>
            <span className="flex flex-col gap-0.5"><span className="text-[14px] font-semibold">{t}</span><span className="text-[12.5px] text-dim">{d}</span></span>
          </li>
        ))}
      </ol>
      <Button className="lv-edge-hover self-end rounded-[8px] px-6 font-semibold" onClick={() => setStep("terms")} autoFocus>Continue</Button>
    </Dialog>
  )

  const quit = () => {
    if (isTauri()) void invoke("quit_app").catch(() => {})
    else toast("Close this window to quit Livery.")
  }
  return (
    <Dialog label="Terms of use" testid="terms">
      <div className="flex flex-col gap-1">
        <h2 className="text-[22px] leading-tight font-semibold">Terms of use</h2>
        <p className="text-[13px] text-dim">Please read these before you use Livery. You only need to accept them once.</p>
      </div>
      <TermsText />
      <div className="flex items-center justify-end gap-2 border-t border-line pt-4">
        <Button variant="outline" className="rounded-[8px] px-5" onClick={quit}>Quit</Button>
        <Button className="lv-edge-hover rounded-[8px] px-6 font-semibold" onClick={() => { s.acceptTerms(); toast("Thanks. Livery is ready.") }} autoFocus>Accept</Button>
      </div>
    </Dialog>
  )
}
