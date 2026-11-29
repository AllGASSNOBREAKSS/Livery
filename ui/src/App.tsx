import { useEffect } from "react"
import { isTauri, invoke } from "@tauri-apps/api/core"
import { MotionConfig } from "motion/react"
import { Toaster } from "@/components/ui/sonner"
import { TooltipProvider } from "@/components/ui/tooltip"
import { StoreProvider, useStore } from "@/store"
import { LOOKS } from "@/lib/looks"
import { PageBoundary } from "@/views/common"
import { Shell } from "@/views/shell"
import { Welcome } from "@/components/welcome"

function Root() {
  const s = useStore()

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.key.toLowerCase() === "q" && isTauri()) { e.preventDefault(); void invoke("quit_app") }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])

  return (
    // Motion follows the OS setting; the Animations switch in Settings turns it off for Livery too.
    <MotionConfig reducedMotion={s.motion ? "user" : "always"}>
      <div className="h-full min-h-[640px] min-w-[1000px]">
        <Shell />
      </div>
      <PageBoundary><Welcome /></PageBoundary>
      <Toaster position="bottom-right" theme={LOOKS[s.look].dark ? "dark" : "light"} />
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
