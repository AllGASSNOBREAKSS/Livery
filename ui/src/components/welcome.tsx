import { useState } from "react"
import { toast } from "sonner"
import { useStore } from "@/store"
import { api } from "@/lib/engine"
import { THEMES } from "@/themes"
import { BrandLogo } from "@/logos"
import { Button } from "@/components/ui/button"

export function Welcome() {
  const s = useStore(), [step, setStep] = useState(0), [busy, setBusy] = useState(false)
  if (!s.online || s.settings.firstRunDone) return null
  const found = s.apps.filter((a) => a.installed || a.running)
  const ready = s.backgrounds.filter((b) => b.group === "we").length
  async function next() {
    if (step === 0) {
      setBusy(true)
      try { await api("/api/we/scan", "POST", {}); await s.refresh(); setStep(1) }
      catch (e) { toast.error((e as Error).message) }
      finally { setBusy(false) }
    } else if (step === 1) setStep(2)
    else s.patch({ settings: { firstRunDone: true } })
  }
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 backdrop-blur-sm">
      <section role="dialog" aria-modal="true" aria-label="Welcome to Livery" className="glass flex w-[560px] max-w-[90vw] flex-col gap-5 rounded-3xl bg-neutral-950 p-8">
        <p className="text-xs tracking-widest text-[#F5D30A] uppercase">Welcome to Livery · {step + 1} of 3</p>
        <h2 className="text-2xl font-semibold">{["We found these AI apps", "Your wallpapers", "Pick a theme"][step]}</h2>
        {step === 0 && (found.length
          ? <div className="grid grid-cols-2 gap-3">{found.map((a) => <div key={a.id} className="flex items-center gap-3 text-sm"><BrandLogo id={a.id} size={18} />{a.name}</div>)}</div>
          : <p className="text-sm text-white/65">No supported AI apps found yet. They show up as soon as you install one.</p>)}
        {step === 1 && <p className="text-sm text-white/65">{ready ? `${ready} Wallpaper Engine wallpapers are ready.` : s.we.emptyNotice || "No Wallpaper Engine library found. You can add your own images later."}</p>}
        {step === 2 && (
          <select aria-label="Welcome theme" value={s.themeId} onChange={(e) => s.setTheme(e.target.value)} className="rounded-xl border border-white/20 bg-neutral-900 p-3">
            {THEMES.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        )}
        <Button disabled={busy} onClick={next}>{busy ? "Importing your Wallpaper Engine library…" : step === 2 ? "Start Livery" : "Continue"}</Button>
      </section>
    </div>
  )
}
