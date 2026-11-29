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
        className={cn("lv-rise flex max-h-[88vh] w-[580px] max-w-[92vw] flex-col gap-5 rounded-[18px] bg-surface p-8 ring-1 ring-line", className)}>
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

/** The Terms of use: four plain points and nothing else. Shown once at first install (Accept / Quit) and from Settings → Privacy. */
export const TERMS = [
  "Livery takes over the look of supported AI dashboards and changes their interface to enhance it.",
  "Livery may restart supported apps so they open with Livery attached. It never edits your chats.",
  "We don't store any personal data on our side.",
  "We take no responsibility for how you use Livery or how it affects your system.",
]
export function TermsText() {
  return (
    <ul className="-mx-1 flex min-h-0 list-disc flex-col gap-2.5 overflow-y-auto pr-1 pl-6 text-[13.5px] leading-relaxed marker:text-dim" data-testid="terms-text">
      {TERMS.map((t) => <li key={t}>{t}</li>)}
    </ul>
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
      <Button className="self-end rounded-[8px] px-6 font-semibold" onClick={() => setStep("terms")} autoFocus>Continue</Button>
    </Dialog>
  )

  const quit = () => {
    if (isTauri()) void invoke("quit_app").catch(() => {})
    else toast("Close this window to quit Livery.")
  }
  return (
    <Dialog label="Terms of use" testid="terms">
      <h2 className="text-[22px] leading-tight font-semibold">Terms of use</h2>
      <TermsText />
      <div className="flex items-center justify-end gap-2 border-t border-line pt-4">
        <Button variant="outline" className="rounded-[8px] px-5" onClick={quit}>Quit</Button>
        <Button className="rounded-[8px] px-6 font-semibold" onClick={() => { s.acceptTerms(); toast("Thanks. Livery is ready.") }} autoFocus>Accept</Button>
      </div>
    </Dialog>
  )
}
