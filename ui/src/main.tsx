import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
// Fonts for Livery's own UI only. Coolvetica (all text, the name in bold) loads from public/fonts (index.css);
// Instrument Sans is the fallback for text until those files are in place. Themed apps keep their own fonts.
import "@fontsource/ibm-plex-mono/400.css"
import "@fontsource-variable/instrument-sans"
import "./index.css"
import App from "./App.tsx"
import { applyLookToDocument } from "@/lib/looks"

// Paint the look before React mounts, so there is no flash of unstyled colours.
applyLookToDocument()

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
