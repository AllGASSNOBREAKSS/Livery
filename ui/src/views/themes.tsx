import { ThemeTile } from "@/components/theme-tile"
import { THEMES } from "@/themes"
import { useStore } from "@/store"
import { PageHeader } from "./common"

export function ThemesView() {
  const s = useStore()
  return (
    <div className="flex flex-col pb-8">
      <PageHeader eyebrow="Themes" title="Pick a look.">
        Click a theme to put it on every AI app. You can give one app its own theme on the Apps page.
      </PageHeader>
      <div className="grid grid-cols-3 gap-4 px-8">
        {THEMES.map((t) => <ThemeTile key={t.id} t={t} active={s.themeId === t.id} onPick={() => s.setTheme(t.id)} />)}
      </div>
    </div>
  )
}
