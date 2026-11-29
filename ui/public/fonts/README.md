# Studio fonts

Drop these two files into this folder (`ui/public/fonts/`), with exactly these names:

| File | Used for | CSS family |
| --- | --- | --- |
| `ShadowOfTheDeads.otf` | The app name "Livery" only | `Shadow of the Deads` |
| `Coolvetica Rg.otf` | All other Studio text | `Coolvetica` |

`ui/src/index.css` loads them with `font-display: swap`. Until the files are here, Studio falls back to
Bebas Neue / Impact for the name and Instrument Sans (then the system font) for text, so nothing breaks.

Rebuild Studio after adding them (`npm --prefix ui run build`). Check each font's licence allows
bundling in a desktop app before shipping.
