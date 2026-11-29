import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
// Fonts for Livery's own UI only (one family per App look). Themed apps keep their own fonts.
import "@fontsource-variable/archivo/wdth.css"
import "@fontsource/ibm-plex-sans/400.css"
import "@fontsource/ibm-plex-sans/500.css"
import "@fontsource/ibm-plex-sans/600.css"
import "@fontsource/ibm-plex-mono/400.css"
import "@fontsource-variable/instrument-sans"
import "./index.css"
import App from "./App.tsx"
import { applyLookToDocument, readSavedLook, DEFAULT_LOOK } from "@/lib/looks"

// Paint the saved look before React mounts, so there is no flash of the default look.
applyLookToDocument(readSavedLook() ?? DEFAULT_LOOK)

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
