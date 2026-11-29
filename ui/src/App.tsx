import { useEffect } from "react"
import { isTauri, invoke } from "@tauri-apps/api/core"
import { MotionConfig } from "motion/react"
import { Toaster } from "@/components/ui/sonner"
import { TooltipProvider } from "@/components/ui/tooltip"
import { StoreProvider, useStore } from "@/store"
import { PageBoundary } from "@/views/common"
import { Shell } from "@/views/shell"
import { Welcome } from "@/components/welcome"
import { WeConnectHost } from "@/components/we-connect"

function Root() {
  const s = useStore()

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.key.toLowerCase() === "q" && isTauri()) { e.preventDefault(); void invoke("quit_app") }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])

  // Livery's Animations switch drives the brand glow and cross-fades (index.css); hidden windows pause them.
  useEffect(() => { document.documentElement.dataset.motion = s.motion ? "on" : "off" }, [s.motion])
  useEffect(() => {
    const sync = () => document.documentElement.classList.toggle("lv-hidden", document.hidden)
    sync()
    document.addEventListener("visibilitychange", sync)
    return () => document.removeEventListener("visibilitychange", sync)
  }, [])

  return (
    // Livery's own Animations switch decides; the OS reduced-motion setting is ignored at the owner's request.
    <MotionConfig reducedMotion={s.motion ? "never" : "always"}>
      <div className="h-full min-h-[640px] min-w-[1000px]">
        <Shell />
      </div>
      <PageBoundary><Welcome /></PageBoundary>
      <PageBoundary><WeConnectHost /></PageBoundary>
      <Toaster position="bottom-right" theme={s.dark ? "dark" : "light"} />
    </MotionConfig>
  )
}

export default function App() {
  return (
    <StoreProvider>
      <TooltipProvider delayDuration={200}>
        <Root />
      </TooltipProvider>
    </StoreProvider>
  )
}
