// Applies Studio's dark mode before the first paint, so the window never flashes light. lib/looks.ts takes over
// once the app loads. A plain file (not inline) because the CSP only allows scripts from 'self'.
try {
  if (localStorage.getItem("livery:dark") === "true") {
    var r = document.documentElement
    r.dataset.theme = "dark"; r.classList.add("dark"); r.style.colorScheme = "dark"; r.style.background = "#141518"
  }
} catch (e) { /* storage blocked: light */ }
