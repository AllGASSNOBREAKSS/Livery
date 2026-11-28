import { Kbd, KbdGroup } from "@/components/ui/kbd"
import { CornerPanel } from "@/components/corner-panel"
import { PageHeader } from "./common"
import { MiniDashboard } from "./preview"

export function PanelView() {
  return (
    <div className="flex flex-col pb-8">
      <PageHeader eyebrow="Corner panel" title="Lives inside every AI app.">
        Click the mark bottom-right. The panel pours out of it like a macOS genie and sucks back in when you close it. Esc closes it, <KbdGroup><Kbd>Ctrl</Kbd><Kbd>Alt</Kbd><Kbd>Space</Kbd></KbdGroup> opens it anywhere. Everything you change here hits the dashboard instantly.
      </PageHeader>
      <div className="px-8">
        <div className="relative overflow-hidden rounded-2xl border border-white/10">
          <MiniDashboard className="h-[700px]" big>
            <CornerPanel appId="chatgpt" />
          </MiniDashboard>
        </div>
      </div>
    </div>
  )
}
