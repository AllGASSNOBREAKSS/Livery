# Studio font

Drop this file into this folder (`ui/public/fonts/`), with exactly this name:

| File | Used for | CSS family |
| --- | --- | --- |
| `Coolvetica Rg.otf` | All Studio text, and the app name "Livery" in bold | `Coolvetica` |

`ui/src/index.css` loads it with `font-display: swap`. Until the file is here, Studio falls back to
Instrument Sans (then the system font), so nothing breaks.

Rebuild Studio after adding it (`npm --prefix ui run build`). Check the font's licence allows bundling in a
desktop app before shipping.
