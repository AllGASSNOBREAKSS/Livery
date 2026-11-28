import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import "@fontsource-variable/geist"
import "@fontsource-variable/geist-mono"
import "@fontsource/space-grotesk/500.css"
import "@fontsource/space-grotesk/700.css"
import "@fontsource/jetbrains-mono/400.css"
import "@fontsource/instrument-serif/400.css"
import "@fontsource/playfair-display/600.css"
import "@fontsource/press-start-2p/400.css"
import "@fontsource/vt323/400.css"
import "@fontsource/syne/600.css"
import "@fontsource/orbitron/600.css"
import "@fontsource/fraunces/500.css"
import "@fontsource/ibm-plex-mono/400.css"
import "@fontsource/outfit/400.css"
import "@fontsource/outfit/600.css"
import "@fontsource/caveat/500.css"
import "./index.css"
import App from "./App.tsx"

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
