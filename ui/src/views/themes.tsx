import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { THEMES } from "@/themes"
import { useStore } from "@/store"
import { KIND_LABEL, themeArt } from "@/lib/look"
import { cn } from "@/lib/utils"
import { PageHeader, SectionHead } from "./common"
import { LivePreview } from "./preview"

/** Names of the apps that wear a theme right now. */
function useUsedBy() {
  const s = useStore()
  return (id: string) => s.apps.filter((a) => a.status === "styled" && s.themeFor(a) === id).map((a) => a.name)
}

/** Theme chips (names, count and art all come from shared/themes.ts) with the live preview beside them. */
export function ThemesView() {
  const s = useStore()
  const usedBy = useUsedBy()
  const overrides = Object.entries(s.config.perApp || {}).filter(([, v]) => v?.themeId)
  const applyAll = () => {
    if (!overrides.length) { toast(`Every app already uses ${s.theme.name}`); return }
    s.patch({ perApp: Object.fromEntries(overrides.map(([id]) => [id, { themeId: null }])) })
    toast(`${s.theme.name} is on every app`)
  }
  return (
    <>
      <PageHeader title="Themes" right={<Button className="lv-edge-hover h-9 rounded-[8px] px-4 font-semibold" onClick={applyAll}>Use {s.theme.name} on all apps</Button>}>
        A theme restyles every supported AI app: its panels, chat box, colours and background art. Click one to use it.
      </PageHeader>
      <div className="flex min-h-full gap-4">
        <section aria-label="Theme chips" className="lv-edge lv-edge-soft flex w-[300px] shrink-0 flex-col self-start overflow-hidden rounded-[14px] bg-surface ring-1 ring-line">
          <div className="px-4 pt-4 pb-3"><SectionHead title={`All themes · ${THEMES.length}`} desc="Your pick applies at once. Apps with their own theme keep it." /></div>
          {THEMES.map((t) => {
            const on = t.id === s.themeId
            const users = usedBy(t.id)
            return (
              <button key={t.id} type="button" onClick={() => s.setTheme(t.id)} aria-pressed={on} aria-label={`${t.name} theme`} title={t.desc}
                className={cn("lv-edge-hover flex h-[58px] shrink-0 items-center gap-3 border-t border-line px-3 text-left hover:bg-raised", on && "bg-raised")}>
                <span className="h-[42px] w-[64px] shrink-0 rounded-[8px]" style={{ background: themeArt(t), boxShadow: on ? "0 0 0 2px var(--lv-text)" : "0 0 0 1px var(--lv-line)" }} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-[13.5px] font-semibold">{t.name}</span>
                  <span className="truncate text-[12px] text-dim">{KIND_LABEL[t.kind] ?? t.kind}{users.length ? ` · ${users.join(", ")}` : ""}</span>
                </span>
                {on && <span className="rounded-full bg-hot px-2 py-0.5 text-[11px] font-semibold text-on-hot">On</span>}
              </button>
            )
          })}
        </section>
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <SectionHead title="Preview" desc={`How your apps look with ${s.theme.name} and your wallpaper. ${s.theme.desc}.`} />
          <div className="lv-edge flex min-h-[420px] flex-1 overflow-hidden rounded-[14px] shadow-[0_10px_30px_rgba(10,12,20,.12)] ring-1 ring-line">
            <LivePreview className="flex-1" />
          </div>
        </div>
      </div>
    </>
  )
}
