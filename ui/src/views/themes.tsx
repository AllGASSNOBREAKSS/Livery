import { Check } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { THEMES, type Theme } from "@/themes"
import { useStore } from "@/store"
import { KIND_LABEL } from "@/lib/look"
import { cn } from "@/lib/utils"
import { PageHeader } from "./common"
import { LivePreview } from "./preview"

const chip = (t: Theme) => ({ background: t.wall, boxShadow: "inset 0 0 0 1px rgba(255,255,255,.2)" })

/** Names of the apps that wear a theme right now. */
function useUsedBy() {
  const s = useStore()
  return (id: string) => s.apps.filter((a) => a.status === "styled" && s.themeFor(a) === id).map((a) => a.name)
}

/** Paddock: a dense table with 33 px rows and 1 px separators, the live preview under it. */
function PaddockThemes() {
  const s = useStore()
  const usedBy = useUsedBy()
  const cols = "grid grid-cols-[28px_minmax(0,1fr)_minmax(0,130px)_minmax(0,190px)_86px] items-center px-5"
  return (
    <div className="flex min-h-full flex-col">
      <div aria-hidden className={cn(cols, "h-[30px] bg-surface text-[11px] text-dim")}>
        <span /><span>Theme</span><span>Style</span><span>Used by</span><span />
      </div>
      {THEMES.map((t) => {
        const on = t.id === s.themeId
        const users = usedBy(t.id)
        return (
          <button key={t.id} type="button" onClick={() => s.setTheme(t.id)} aria-pressed={on} aria-label={`${t.name} theme`}
            className={cn(cols, "h-[33px] shrink-0 border-t border-line text-left text-[13px] hover:bg-raised", on ? "bg-raised" : "bg-surface")}>
            <span className="h-4 w-5 rounded-[3px]" style={chip(t)} />
            <span className="truncate font-medium">{t.name}</span>
            <span className="truncate text-dim">{KIND_LABEL[t.kind]}</span>
            <span className="truncate pr-3 text-dim">{users.length ? users.join(", ") : "—"}</span>
            <span className={cn("justify-self-end text-[12px] font-semibold", on ? "text-hot" : "text-dim")}>
              {on ? <span className="flex items-center gap-1"><Check className="size-3.5" />Selected</span> : "Select"}
            </span>
          </button>
        )
      })}
      <div className="m-4 flex min-h-[240px] flex-1 overflow-hidden rounded-[10px] ring-1 ring-line">
        <LivePreview className="flex-1" />
      </div>
    </div>
  )
}

/** Cockpit: a large live preview with a row of seven theme tiles under it. */
function CockpitThemes() {
  const s = useStore()
  return (
    <div className="flex min-h-full flex-col gap-2.5">
      <div className="flex min-h-[300px] flex-1 overflow-hidden rounded-[8px] ring-1 ring-line">
        <LivePreview className="flex-1" />
      </div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(124px,1fr))] gap-2.5">
        {THEMES.map((t) => {
          const on = t.id === s.themeId
          return (
            <button key={t.id} type="button" onClick={() => s.setTheme(t.id)} aria-pressed={on} aria-label={`${t.name} theme`}
              className={cn("flex min-w-0 flex-col overflow-hidden rounded-[8px] bg-surface text-left ring-1", on ? "ring-hot" : "ring-line hover:ring-dim")}>
              <span className="h-[54px]" style={{ background: t.wall }} />
              <span className="flex min-w-0 flex-col px-2.5 py-2">
                <span className="truncate text-[12.5px] font-medium">{t.name}</span>
                <span className="truncate text-[11px] text-dim">{KIND_LABEL[t.kind]}</span>
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

/** Swatchbook: theme chips at 58 px each, the live preview beside them. */
function SwatchThemes() {
  const s = useStore()
  return (
    <div className="flex min-h-full gap-4">
      <section aria-label="Theme chips" className="flex w-[300px] shrink-0 flex-col overflow-hidden rounded-[14px] bg-surface ring-1 ring-line">
        {THEMES.map((t, i) => {
          const on = t.id === s.themeId
          return (
            <button key={t.id} type="button" onClick={() => s.setTheme(t.id)} aria-pressed={on} aria-label={`${t.name} theme`}
              className={cn("flex h-[58px] shrink-0 items-center gap-3 px-3 text-left hover:bg-raised", i > 0 && "border-t border-line", on && "bg-raised")}>
              <span className="h-[42px] w-[64px] shrink-0 rounded-[8px]" style={{ background: t.wall, boxShadow: on ? "0 0 0 2px var(--lv-text)" : "0 0 0 1px var(--lv-line)" }} />
              <span className="flex min-w-0 flex-1 flex-col"><span className="truncate text-[13.5px] font-semibold">{t.name}</span><span className="truncate text-[12px] text-dim">{KIND_LABEL[t.kind]}</span></span>
              {on && <span className="rounded-full bg-hot px-2 py-0.5 text-[11px] font-semibold text-on-hot">On</span>}
            </button>
          )
        })}
      </section>
      <div className="flex min-h-[420px] min-w-0 flex-1 overflow-hidden rounded-[14px] shadow-[0_10px_30px_rgba(10,12,20,.12)] ring-1 ring-line">
        <LivePreview className="flex-1" />
      </div>
    </div>
  )
}

export function ThemesView() {
  const s = useStore()
  const overrides = Object.entries(s.config.perApp || {}).filter(([, v]) => v?.themeId)
  const applyAll = () => {
    if (!overrides.length) { toast(`Every app already uses ${s.theme.name}`); return }
    s.patch({ perApp: Object.fromEntries(overrides.map(([id]) => [id, { themeId: null }])) })
    toast(`${s.theme.name} is on every app`)
  }
  const sentence = s.look === "swatch" ? "Pick a chip. It covers the whole dashboard." : "Seven looks. Each one restyles the whole dashboard, edge to edge."
  return (
    <>
      <PageHeader title="Themes" right={<Button className="h-9 rounded-[6px] px-4 font-semibold" onClick={applyAll}>Apply {s.theme.name} to all apps</Button>}>
        {sentence}
      </PageHeader>
      {s.look === "paddock" ? <PaddockThemes /> : s.look === "cockpit" ? <CockpitThemes /> : <SwatchThemes />}
    </>
  )
}
