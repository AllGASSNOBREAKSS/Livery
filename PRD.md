# Livery v2: one-shot build PRD

**Owner:** Huzaif Ahmed (GitHub `AllGASSNOBREAKSS`)
**Repo:** https://github.com/AllGASSNOBREAKSS/prismdeck (currently named PrismDeck; the product is now **Livery**)
**Branch to work on:** `version-2` (git can't use spaces, so "Version 2" becomes `version-2`). Merge into `main` only when every acceptance check in §14 passes.
**Everything you need is in:** `D:\Livery\` (see §2)
**Date written:** 2026-11-28

---

## 0. How to use this document (read first, coding agent)

You are the engineer shipping Livery v2 end to end. Work through the milestones in §13 in order and don't stop until §14 is fully green. If something blocks you, write down what you tried, pick the safest workable option, note it in `HANDOFF.md`, and keep going. Only stop to ask the owner for something that can't be undone or that needs his hands: a password, a code-signing certificate, approving a GitHub secret, or closing an app he has open with unsaved work.

Rules that override everything else:

1. **Read before you touch anything:** this PRD, then `D:\Livery\AGENT_PROMPT.md`, then the repo's `HANDOFF.md`, `AGENTS.md` and `README.md`.
2. **Never modify another app's files.** That means no `app.asar` edits, no patching of signed EXEs, nothing written into `WindowsApps`. Everything Livery does happens at runtime (CDP or the browser extension) and disappears the moment it's turned off. This rule is already in `HANDOFF.md`; keep it.
3. **Never pass `--remote-debugging-port` to Claude Desktop** (`Claude.exe` / `claude-desktop.exe`). It hard-crashes with "refusing to start". Claude stays on Glass Window mode or the extension.
4. **Never force-kill `Antigravity.exe`** while an agent session runs inside it. Never kill any app the owner has open without asking first, because it may hold unsaved work.
5. **Git identity** must be `ALLGASSNOBREAKSS <137570698+AllGASSNOBREAKSS@users.noreply.github.com>`. Never commit as `Feylo`.
6. **Update `HANDOFF.md` every session:** Session Log, Current Verified State and Next Priorities.
7. **"Done" means verified on this PC after your final edit:** tests pass, the installer builds, the app installs, it launches, it themes real apps, and it stays inside the performance budget (§9). A step isn't done until you've seen it working.

---

## 1. What Livery is

Livery is a Windows desktop app that re-skins the AI apps people use every day (Claude, ChatGPT, Codex, Kimi, DeepSeek, Ollama / Open WebUI, Antigravity, OpenCode, plus Cursor, Gemini, Grok and Hermes where the repo already supports them). It gives them clear glass, 40 themes, custom fonts, layout tweaks, 4K/8K wallpapers and the owner's Wallpaper Engine library. It never touches the apps' files.

It has three surfaces:

1. **Livery Studio:** the desktop window (Studio, Themes, Tweaks, Wallpapers, Apps, Corner panel, Settings, Brand lab).
2. **The corner orb and panel:** a small Grain mark bottom-right inside every themed AI app. Clicking it opens a panel with a macOS-style genie animation. The panel has four tabs (Themes, Backgrounds, Tweaks, Apps) and shows "Livery" centered in its footer.
3. **The engine:** a background service in the tray that finds apps, injects styles, imports wallpapers and keeps everything running after the window closes.

### Why v2 exists: owner-reported problems in v1 (must all be fixed)

- Opening the corner panel inside Codex, Claude and the others makes the whole dashboard **glitch, stutter and lag**, with heavy CPU/GPU/RAM use and a sluggish PC.
- The UI looks poor. There's **only one theme**, with bad colors and background.
- Glass doesn't reach everything: **the search bar, the prompt bar and the right-side task output panel don't change**. It also can't tell what to style. On Kimi the whole screen blurs.
- No proper installer, no clean launch, no auto-update.

### Root causes found in the v1 code (fix these specifically)

| Cause | Where | Fix in v2 |
|---|---|---|
| Huge full-screen blurred glow (`filter: blur(46px)`, 130% of the screen, animated forever, behind every app) | `src/themes/compiler.mjs` `.prismdeck-wp-aura` | Replace with a static pre-blurred image at screen resolution. No animated blur, ever. |
| Blur stacked on every surface: each `.part`, sidebar, panel and composer gets its own `backdrop-filter`, often nested | `src/themes/platform-rules.mjs` | Maximum of **3** blur surfaces per app. Never nest one inside another. Big containers get tint only. |
| Every slider move rebuilds all the CSS and pushes it to every app | Studio `onInput` → `PATCH /api/config` → CDP | Preview locally, send once 150 ms after input stops, and send only when the CSS hash changes. Cap at 4 pushes/sec. |
| The engine re-syncs every 65 ms for 5 seconds after any change, then polls every 3–10 s | `sidecars/daemon/main.mjs` | Use CDP `Target.setDiscoverTargets` events plus file watchers. The fallback poll runs every 15 s when idle and 30 s when nothing is attached. |
| Selectors too broad (`[class*="sidebar"]` matching `.app.has-sidebar` on Kimi) | `platform-rules.mjs` | Smart Mode tags real surfaces with roles (§6) and the CSS targets roles. Per-platform rules become small overrides. |
| Video wallpaper decoded at source resolution in every app | runtime | Re-encode to screen size, cap at 30 fps, pause when hidden, and disable on battery (§8). |

---

## 2. What's in `D:\Livery`

```
D:\Livery\
  PRD.md                      ← this file
  AGENT_PROMPT.md             ← paste-ready kickoff prompt
  README.md                   ← folder index
  ui\livery-ui-source.zip     ← the approved UI, full source (React 19 + Vite + Tailwind 4)
  ui\livery-ui-prototype.zip  ← built prototype; open index.html with any static server
  ui\UI_SOURCES.md            ← where every component came from
  screens\01..14-*.png        ← approved screens; the UI must match these
  logo\livery-grain*.svg      ← chosen mark (Grain): color, mono white/black, app icon, animated, on-light
  logo\png\*.png              ← 16–512 px rasters
  logo\livery.ico             ← app/installer icon (16–256)
  logo\livery-tray.ico        ← tray icon (16–32)
```

Live prototype link: https://claude.ai/artifact/89FxVyLE2TVekEaHruU28z (same build as `ui\livery-ui-prototype.zip`).

The UI in `livery-ui-source.zip` is approved by the owner. **Port it as it is. Don't redesign it.** Replace mock data with real engine data. Keep every component, animation, theme, tweak and screen.

---

## 3. Brand

- **Name:** Livery. Window title "Livery", tray tooltip "Livery". The installer is named `Livery_<version>_x64-setup.exe`.
- **Mark:** Grain. It's a dithered disc built from a 12×12 Bayer grid: lit from the top-left, the brightest cells in yellow, the rest white, with a thin ring. Its source of truth is `Logo id="grain"` in `src/brand.tsx` plus the files in `D:\Livery\logo`.
  - App/installer icon: `livery.ico`.
  - Tray icon: `livery-tray.ico`. Use the mono-white version when Windows is in dark mode and the mono-black SVG version in light mode.
  - The corner orb uses the animated SVG (a gentle shimmer, stopped when `prefers-reduced-motion` is set).
- **Look:** clear glassmorphism over black. Text is white, grey or black, with yellow `#F5D30A` as the only accent in Livery's own UI. Fonts are Geist and Geist Mono, bundled locally with no CDN. (The themes applied to other apps can be any color; that's the point of them.)
- **Rename everything:** package names, window titles, tray, installer, README, extension name, CSS ids (`prismdeck-*` → `livery-*`), data attributes (`data-prismdeck` → `data-livery`), the lock file, and logs.
  - Keep a compatibility shim that removes any old `prismdeck-*` nodes it finds.
  - Don't rename the GitHub repo yourself. Ask the owner first, and say in the README that GitHub redirects the old URL.

---

## 4. Architecture

```
Livery.exe (Tauri v2, Rust)
 ├─ Window: Livery Studio (React UI from ui\livery-ui-source.zip)
 ├─ Tray: Open · Pause all · Theme ▸ (8 favourites) · Check for updates · Quit
 ├─ Plugins: single-instance, autostart, global-shortcut, updater, process, log
 └─ Sidecar supervisor ──spawns──► livery-engine.exe (Node runtime + bundled engine)
                                     ├─ HTTP + SSE on 127.0.0.1:<port>  (token-protected)
                                     ├─ CDP injector (existing src/cdp/*)
                                     ├─ Platform detector (existing src/platforms/*)
                                     ├─ Theme compiler v2 (§6)
                                     ├─ Wallpaper vault + Wallpaper Engine import (§8)
                                     └─ ffmpeg (bundled) for video re-encode
In each AI app (via CDP or the MV3 extension):
 livery-runtime.js  →  role tagging (Smart Mode) + <style id="livery-theme"> + wallpaper layer
                    →  shadow-DOM corner orb + panel (Preact build of the approved panel)
```

### Language choices and why

- **Rust (Tauri v2)** for the shell, tray, autostart, hotkey, updater and installer. It's small (about 10 MB), uses Windows' built-in WebView2, and has no Electron bloat. It replaces the C# `csc.exe` host in `src/desktop/native-app.mjs`. Delete that host once the Tauri shell passes M2.
- **TypeScript** for the UI, the in-page runtime (rewrite `src/runtime/prism-runtime.js` as `runtime/` in TS, bundled with esbuild to one IIFE) and the engine (migrate `.mjs` files to TS gradually; JS with JSDoc is acceptable where porting would add risk).
- **Node runtime for the engine.** It keeps all the existing, tested CDP and Wallpaper Engine code. Bundle the engine with esbuild into one file and ship it as a Tauri `externalBin`.
  - Use **Node SEA** (single executable application) to make `livery-engine.exe` if it works with the code (no dynamic `require` of files).
  - Otherwise ship the official `node.exe` (LTS 22 or newer) next to `engine.cjs` inside the app's resources.
  - Never depend on the user having Node installed.

### Process lifecycle (must be bulletproof)

- **One instance only.** A second launch focuses the existing window (`tauri-plugin-single-instance`).
- **Closing the window hides to the tray.** The engine keeps running and apps stay themed. "Quit" in the tray stops the engine, removes injected styles from every app (`POST /api/cdp/remove`), then exits.
- **Engine supervision.**
  - Rust spawns the engine, reads its port from stdout (`LIVERY_READY port=NNNN token=…`) and health-checks `/api/health` every 10 s.
  - If the engine crashes, restart it with backoff (1 s, 2 s, 5 s, 10 s, then every 30 s) and show a small toast in Studio.
  - The engine is a Windows Job Object child, so it dies with the shell. No orphan processes.
- **Port:** try 19430–19439 and write the chosen one to `%APPDATA%\Livery\engine.json`.
- **Security:**
  - The HTTP API checks a random per-launch bearer token. Studio gets it from Rust over IPC; the extension gets it by pairing once in Studio.
  - Reject requests whose `Origin` isn't Livery, the extension, or empty.
  - Validate all inputs with the existing `schema.mjs` sanitizers.
- **Data folder:** move from the repo-local `.prismdeck-data` to `%APPDATA%\Livery` (config, vault, cache, logs). On first run, if `.prismdeck-data` exists, migrate it once and leave a `MIGRATED.txt`.
- **Logs:** rolling files in `%APPDATA%\Livery\logs` (5 × 2 MB). Never log tokens or file contents.
- **Autostart:** use `tauri-plugin-autostart` for HKCU Run, starting hidden in the tray. Remove the old VBS and `.lnk` launchers, but keep `windows-autostart.mjs`'s backup/restore of shortcuts it changed in v1, and restore them on first v2 run.
- **Global hotkey:** `Ctrl+Alt+Space` opens the corner panel in the app that has focus. If that app isn't themed, it opens Studio.

---

## 5. Studio UI (port the approved design exactly)

Source is `ui\livery-ui-source.zip`. It already contains, installed by the libraries' manual-copy route because the CLIs couldn't reach their sites from the build machine:

- shadcn/ui (all new-york-v4 components)
- Magic UI **Dither** and **File Tree**
- Fancy Components (all)
- Ariakit
- loading.dev spinners
- LobeHub brand icons
- Geist, plus 13 theme fonts via @fontsource
- motion
- html-to-image

`components.json` lists the `@magicui` and `@fancy` registries, so on the owner's PC you may refresh components with `npx shadcn@latest add …`. Don't change their look.

Screens (see `screens\`):

| # | Screen | Real data to wire in |
|---|---|---|
| 01 | Studio: hero with the Grain mark and real app logos orbiting it, live preview, Smart Mode, Impact, connected apps | `/api/platforms`, live CPU/RAM/blur-layer counts from the engine (§9), surface counts from Smart Mode |
| 02 | Themes: 40 themes, 6 categories, search, 3D tilt cards, live preview, Glass/Blur/Dim, edge style | `/api/config` |
| 03 | Tweaks: layout, type, color, effects, clean-up | `/api/config` → `tweaks` |
| 04 | Wallpapers: Wallpaper Engine auto-import pipeline, file tree of the real library, filters, uploads, built-in, 3D carousel | `/api/we/scan`, vault |
| 05 | Apps: real brand logos, connection, status, per-app theme, rescan, on/off, hover card listing themed surfaces | `/api/platforms`, `/api/platforms/:id/toggle` |
| 06, 09–14 | Corner panel demo with genie | the same panel component the runtime uses |
| 07 | Settings: startup, tray, updates, orb on/off, performance guard, shortcuts, restore/quit | Tauri commands + engine |
| 08 | Brand lab | Keep it as a hidden dev screen behind `Ctrl+Shift+B` in release builds |

Requirements:

- **Window:**
  - Frameless, with the custom title bar from the prototype (drag region, minimize, maximize, close-to-tray).
  - Windows 11 Mica or Acrylic under the window via the `window-vibrancy` crate, falling back to the black Dither background.
  - Minimum size 1100×720. Remember size and position. Behave correctly with multiple monitors and DPI scaling of 100–200%.
- **Input:**
  - Every control works by keyboard: `Alt+1..8` switches pages, `Ctrl+K` opens the command palette, `Esc` closes overlays.
  - Respect `prefers-reduced-motion`.
- **First run:** a three-step welcome.
  1. "We found these AI apps" with real logos.
  2. "Importing your Wallpaper Engine library…" running the real pipeline.
  3. "Pick a theme", which then applies it.
- **Empty and error states** for everything: no apps found, engine offline (with a retry button), Wallpaper Engine not installed, zero workshop items.
- **Feedback:** toasts via sonner. Never block the UI on network or disk work.

---

## 6. Theme engine v2 and Smart Mode

### 6.1 Theme model

Port `src/themes.ts` from the UI. It defines 40 themes and 13 fonts, each with wall, glass, alpha, blur, text, muted, accent, onAccent, font, radius, effects and light. Replace `src/themes/presets.mjs` with it, keep IDs stable, and map every old preset to its nearest new theme on migration.

Config shape (extend `schema.mjs`, with clamps and sanitizers):

```ts
{
  themeId: string,
  glass: 0..95, blur: 0..36, dim: 0..80, edge: "specular"|"hairline"|"glow"|"none",
  wallpaper: "theme" | "dither:<pattern>" | "vault:<id>" | "we:<workshopId>",
  tweaks: { sidebar, chatWidth, density, composer, taskPanel, font, fontSize, lineHeight,
            accent, bubble, radius, grain, scanlines, vignette, glow,
            hideUpgrade, hideDisclaimer, hideModelPicker, zen, autoDayNight, cursorTrail },
  perApp: { [platformId]: { enabled: boolean, themeId?: string, overrides?: Partial<...> } },
  smart: boolean, motion: boolean, orb: boolean
}
```

The compiler (`compileThemeCss`) emits:

1. **CSS custom properties** on `html[data-livery="on"]`.
2. **Role rules** (§6.2).
3. **Small per-platform overrides** (what remains of `platform-rules.mjs`, keeping the verified selectors listed in `HANDOFF.md` §6).
4. **Tweak rules.**
5. **Effects:** grain (an SVG noise data URI), scanlines (a repeating gradient), vignette, glow. All static, with no animation.

Cache compiled CSS by `hash(config + platform + rolesVersion)`.

**Fonts inside host apps.** Hosts' Content Security Policies can block font URLs. Load fonts with `new FontFace(name, arrayBuffer)`, with the bytes fetched by the runtime from the engine over CDP `Runtime.evaluate`, or posted from the extension's service worker. Fall back to the system font if that fails, and never break the host.

### 6.2 Smart Mode (the "intelligence")

The goal is to theme the right surfaces in any dashboard, including after the apps change their markup. The runtime does a **one-time scan** when a page loads, plus throttled rescans:

1. **Find candidates.** Walk the DOM, skipping `pre, code, canvas, video, iframe, .xterm, .monaco-editor .view-lines, [contenteditable] *` and the internals of SVGs.
2. **Classify roles** using the computed style, box and semantics, then tag each element with `data-livery-role`:
   - `app-bg`: covers more than 60% of the viewport, with an opaque background (alpha ≥ 0.9).
   - `sidebar`: fixed or sticky, a full-height left or right column 160–420 px wide containing nav or links.
   - `task-panel`: a right column 260–700 px wide, scrollable, in Codex and ChatGPT.
   - `composer`: contains a `textarea`, `[contenteditable=true]` or `#prompt-textarea`, inside a `form` or `[class*=composer]`, in the bottom third.
   - `search`: `input[type=search]`, `[role=searchbox]`, or a placeholder matching `/search|ask|find/i`.
   - `card`, `bubble-user`, `bubble-ai`, `header`, `modal`, `menu`, `upsell` (text matching `/upgrade|go pro|get plus|try .* free/i`), `disclaimer` (text matching `/can make mistakes/i`), and `model-picker`.
3. **Cache per host and build:** a key of host plus a hash of script URLs, stored in `localStorage` inside the host (wrapped in try/catch), so later loads tag instantly.
4. **Rescan** with one `MutationObserver` on `body` (`childList`, `subtree`), debounced to 500 ms and run in `requestIdleCallback` (falling back to a 300 ms timeout). Only examine added subtrees, never the whole DOM. Stop observing while the tab is hidden.
5. **Budget:** a scan must take ≤ 8 ms per idle slice. Yield and continue if it runs over.
6. **Report counts** (`surfaces` per role) to the engine so Studio shows "214 surfaces mapped".

Hard rules:

- Never restyle code blocks, terminals, editors, canvases or video. Keep text contrast at **≥ 4.5:1**: if a theme's text color on the computed glass fails that, add a scrim automatically.
- **Light/dark awareness.** Detect the host's own theme (`data-prism-host-theme` logic already exists) and use the light or dark variant.
- Must fix: Kimi's `.app.has-sidebar` full blur, ChatGPT's `bg-background-composer` and `app-shell-main`, the Codex right output panel, the Claude composer `fieldset`, and every app's search box.

### 6.3 Tweaks (all must visibly work in every supported app)

| Tweak | How |
|---|---|
| Sidebar full / slim / off | role `sidebar` width or display, plus a hover-to-peek in slim mode |
| Chat width | `max-width` on the conversation column and the `--max-conversation-width` vars per app |
| Density | message gaps and padding |
| Floating prompt bar | `composer` becomes a floating pill with a bottom margin |
| Task panel on/off | role `task-panel` |
| Zen | hide everything except the conversation and composer |
| Font, size, line height | `font-family` on text containers only, never on code |
| Accent | buttons, links, the send button, selection, focus rings |
| Bubble style | `bubble-user` |
| Radius | glass surfaces |
| Grain, scanlines, vignette, glow | overlay layers (static) |
| Hide upsells, disclaimer, model picker | `display:none` on the role. Undo restores them. |
| Day/night | switch between the light and dark variants at local sunrise and sunset, from Windows location if allowed, else 07:00/19:00 |
| Cursor trail | Studio only; never injected into hosts |

---

## 7. Corner orb and panel (inside every themed app)

- **Port the approved panel** from `src/components/corner-panel.tsx` to **Preact plus Tailwind-generated CSS**, scoped inside a shadow root (`#livery-panel-host`, closed mode). Target ≤ 140 KB gzipped for the whole runtime. Same look, same four tabs, "Livery" plus the Grain mark centered in the footer, and real brand logos.
- **Data:** the panel reads and writes config through the runtime bridge (CDP binding `Runtime.addBinding('livery')`, or extension messaging) and never calls the HTTP API directly from the host page.
- **Backgrounds tab** must list:
  - the imported Wallpaper Engine items (with 4K/5K/8K badges)
  - **every image the user uploaded** in Studio or the panel, which sync live over SSE
  - the built-ins
  - "Theme default"
  - Uploading from the panel uses the same validation (§8.3).
- **Themes tab:** all 40, with search and category chips.
- **Tweaks tab:** the quick switches, accents, font, glass and blur.
- **Apps tab:** per-app on/off.
- **Genie open and close** (the macOS minimize effect):
  1. Snapshot the panel to a canvas with `html-to-image` (only our own shadow DOM; fonts are already loaded).
  2. Upload it as a WebGL texture.
  3. Draw a 56-row triangle strip. Each frame bends it into a funnel that ends at the orb: phase A curves the sides in, phase B slides the image down the funnel and squeezes it into the point. Opening is the reverse.
  4. Opening takes 560 ms with ease-out; closing takes 500 ms with ease-in.
  5. The reference implementation is `src/components/genie.tsx`. Copy its math exactly.
  6. Pre-snapshot on orb hover. Cache the snapshot until the config changes.
- **Fallbacks:**
  - If the host CSP blocks `data:` images for the snapshot, or WebGL is unavailable, use **24 static slices**: clones of the panel clipped to strips, transformed with the same math.
  - If that fails too, scale and fade out of the orb.
  - Never throw into the host page. Wrap everything.
- **Orb:** 50 px, bottom-right, 20 px inset.
  - Draggable to any corner, with the position saved per app.
  - Auto-moves if it overlaps the host's send button.
  - Hides in full-screen video.
  - Hidden entirely when the Settings toggle "Show the corner mark" is off.
- **Keys:** Esc closes, `Ctrl+Alt+Space` toggles. Focus is trapped while open and returns to the orb on close.
- **Performance:** while closed, the panel uses no animation frames, no observers and no timers. While open, it adds at most one blur layer.

---

## 8. Wallpapers

### 8.1 Wallpaper Engine auto-import (must work on this PC)

Facts verified on the owner's machine on 2026-11-28:

- Wallpaper Engine is installed at `D:\SteamLibrary\steamapps\common\wallpaper_engine`.
- `config.json` there has user key `huzai`. `general.wallpaperconfig.selectedwallpapers.Monitor0.file` points to `D:/SteamLibrary/steamapps/workshop/content/431960/1846805813/scene.pkg`, **but that folder no longer exists**: `workshop\content` is empty, so the reference is stale.
- `projects\defaultprojects` contains `arsenal` and `audiophile`. Each folder holds `<name>.json` and `shaders`, **not** a `project.json`.
- `projects\myprojects` is empty.
- There may also be a Steam library on `C:\Program Files (x86)\Steam`. Check `libraryfolders.vdf`.

Pipeline (reuse and extend `src/wallpaper/discovery.mjs`, `vdf-parser.mjs`, `scene-pkg-extractor.mjs`, `video-optimizer.mjs`, `vault.mjs`):

1. **Steam root:** registry `HKCU\Software\Valve\Steam\SteamPath`, then `HKLM\SOFTWARE\WOW6432Node\Valve\Steam\InstallPath`, then a drive scan (existing).
2. **Libraries:** `steamapps\libraryfolders.vdf` gives every library path.
3. **Wallpaper Engine install:** the `appmanifest_431960.acf` and `common\wallpaper_engine` in any library.
4. **Sources:** `workshop\content\431960\*`, `projects\myprojects\*`, `projects\defaultprojects\*`.
   - Read `project.json`, or for default projects `<folder>.json`.
   - Tolerate a UTF-8 BOM, trailing commas and missing fields.
5. **Classify:**
   - `video`: import directly. Re-encode with ffmpeg when larger than the largest monitor, or not H.264/VP9/AV1.
   - `scene`: extract media from `scene.pkg` with the existing extractor. If that fails, use `preview.gif/jpg` as a static image and mark it "static preview".
   - `web` and `application`: **skip**, with the reason shown ("runs scripts" / "is a program").
   - Below 2560×1440: import but label "Low resolution", and hide it unless "Show low-res" is on.
6. **Previews:** cache a 480 px thumbnail in `%APPDATA%\Livery\cache\we`.
7. **Watch** the workshop and project folders (existing `createWorkshopWatcher`). New subscriptions import within 10 s and show a toast.
8. **Stale config entries** (like the BMW item above): show "Last used wallpaper was removed from Steam" and don't crash.
9. **Zero items:** show the empty state "Wallpaper Engine is installed but has no downloaded wallpapers. Subscribe to some in Steam Workshop and they'll appear here automatically", with an "Open Steam Workshop" button (`steam://url/SteamWorkshopPage/431960`).
10. **Performance:** run the whole scan off the UI thread. It must be idempotent, take under 3 s for 500 items with a warm cache, and never block engine requests.

### 8.2 Built-in and desktop

- Ship the 6 built-in art pieces (port `wallArt()` to generate 3840×2160 PNGs at build time) and 3 live Dither patterns (Studio only, never in hosts).
- Keep "Desktop acrylic" (`__desktop__`): read the current Windows wallpaper and serve a pre-blurred copy, regenerated only when the wallpaper changes.

### 8.3 Upload rules (same everywhere)

- **Accepted types:** PNG, JPG, WebP, AVIF, GIF, MP4, WebM, MOV, MKV.
- **Size:** at least **2560×1440**, aspect ratio between 1.5 and 3.6 (16:10 to 32:9), at most 512 MB.
- **Rejections must say exactly what to do**, e.g. "Too small: 1920×1080. Upload at least 2560×1440; 3840×2160 (4K) or 7680×4320 (8K) look best."
- **Check the real pixel size**, both in the UI before upload and again in the engine (headers for images, ffprobe for video).
- **Store in the vault.** Videos get optimized to screen size, 30 fps and no audio, using ffmpeg.

### 8.4 How wallpapers are shown inside hosts

- **Images:** a single `<img>` layer with `object-fit: cover`. Downscale to the window size, served from the engine and handed to the page as a `blob:` URL (the existing CSP-safe path). Pre-blur on the engine side when the theme needs it. **Never use CSS `filter: blur()` on a full-screen layer.**
- **Video:**
  - One `<video>` per host, muted, `playsinline`, capped at 30 fps via the re-encode.
  - Pause on `visibilitychange` (hidden), on window blur longer than 60 s, on battery (Settings), and when "Motion" is off.
  - Resume on focus.
- **Dim, vignette and grain** are a single static overlay.

---

## 9. Performance budget (hard requirements, measured on this PC)

| Metric | Budget |
|---|---|
| Engine + shell idle CPU (all apps themed, image wallpaper) | **< 1%** average over 5 minutes |
| Engine + shell idle RAM | **< 250 MB** combined (shell ~60–100 MB WebView2, engine < 120 MB) |
| Added CPU per themed host app at idle (image wallpaper) | **< 1%** |
| Added CPU per themed host app with video wallpaper, focused | **< 6%**; **0%** while minimized or hidden |
| Added GPU per host app | No sustained increase above 5% with image wallpapers |
| Blur layers per host | **≤ 3**, never nested |
| Theme change applied in host | **< 120 ms** after release of the control |
| Slider dragging | 60 fps in Studio; hosts update at most 4×/s |
| Corner panel open/close | 60 fps on integrated GPUs; no frames over 32 ms |
| Studio cold start | < 1.5 s to first paint |
| Installer size | **≤ 300 MB** (owner's hard cap is 3 GB; expected ~120 MB) |

Required engineering:

- **Measure:** add a perf panel, Settings → "Performance details", fed by `/api/perf`, showing live CPU %, RAM and blur-layer count per host.
- **Auto-degrade:** if a host's frame time is above 25 ms for 3 s, drop blur by 40% and disable effects there, then show "Livery lowered effects in Codex to keep it smooth".
- **Stay idle-friendly:**
  - Don't use `setInterval` in the runtime.
  - Don't put `will-change` on large layers.
  - Animations use only `transform` and `opacity`.
  - Stop all animations when the document is hidden.
- **Benchmark script:** add `scripts/perf-check.ps1`. It samples `Get-Counter '\Process(*)\% Processor Time'` and working set for Livery and each host app over 5 minutes, with themes off and on, and writes `perf-report.md`. Attach the report to the PR.

---

## 10. App detection and logos

- **Logos:** use the official marks from `@lobehub/icons-static-svg` (already in the UI: `src/logos.tsx`). Never fall back to letters for supported apps.
- **Supported apps:** Claude, ChatGPT, Codex, Kimi, DeepSeek, Ollama, Antigravity, OpenCode, Cursor, Gemini, Grok, Hermes.
- **Detection:** keep `src/platforms/registry.mjs` and `detector.mjs`.
- **Status per app:** `styled`, `scanning`, `running (needs relaunch)`, `installed`, `not installed` or `paused`.
- **Relaunch for apps that need a debug port** (ChatGPT/Codex on 9333, Ollama on 9229):
  - Show "Relaunch ChatGPT with Livery". It warns "This will close ChatGPT. Unsaved drafts may be lost." and waits for a click.
  - Never relaunch automatically.
  - Optionally patch the user's own Start Menu shortcut, with backup and restore (existing code).
- **Browser:** for web apps (claude.ai, chatgpt.com, kimi.com, chat.deepseek.com, Open WebUI), rebrand the MV3 extension to "Livery Companion", use pairing (§4), and run the same runtime.

---

## 11. Installer, updates and releases

- **Tauri bundler:** NSIS, per-user install to `%LOCALAPPDATA%\Programs\Livery` (no admin), producing `Livery_<ver>_x64-setup.exe`.
  - **WebView2:** use the embedded bootstrapper mode `downloadBootstrapper`, with an offline fallback build option.
  - Start Menu shortcut, optional desktop shortcut, and "Launch Livery" at the end.
  - Icon `livery.ico`.
  - **Uninstall:** removes the app, stops the engine, restores any shortcuts Livery changed, removes autostart, and asks whether to keep `%APPDATA%\Livery`.
- **Auto-update:** `tauri-plugin-updater`.
  - Endpoint: `https://github.com/AllGASSNOBREAKSS/prismdeck/releases/latest/download/latest.json`.
  - Generate the signing keypair with `npx tauri signer generate`. The private key goes in the GitHub secret `TAURI_SIGNING_PRIVATE_KEY`, **and the owner must add it himself.** Print exact instructions and never commit the key. The public key goes in `tauri.conf.json`.
  - Check on start and every 6 h. Settings has "Install updates automatically": on means download silently and install on the next quit; off means show a toast.
  - "Check for updates" is also in the tray.
- **Release CI:** `.github/workflows/release.yml` on tag `v*`, running on `windows-latest`.
  1. `npm ci`
  2. Tests
  3. Build the UI
  4. Bundle the engine with esbuild (plus SEA or `node.exe`)
  5. Fetch ffmpeg essentials with a pinned version and SHA256 check
  6. `tauri build`
  7. Upload `Livery_*_x64-setup.exe`, `.sig` and `latest.json` to the GitHub Release
- **Also add** `ci.yml` (tests and lint on push/PR).
- **Code signing:** if the owner later provides a certificate, wire `signtool`. Until then, document the SmartScreen "More info → Run anyway" step in the README.
- **README:** a big "Download for Windows" button linking to `releases/latest`, screenshots from `D:\Livery\screens`, a features list, privacy notes (everything is local and nothing is uploaded), and uninstall steps.

---

## 12. Repository layout after v2

```
app/                      Tauri v2 project (src-tauri/ + Rust)
ui/                       Studio React app (from livery-ui-source.zip)
runtime/                  in-page runtime + Preact corner panel (TS → dist/livery-runtime.js)
engine/                   Node engine (moved from src/, sidecars/, cli/)
extension/                Livery Companion MV3
scripts/                  perf-check.ps1, make-icons, fetch-ffmpeg
test/                     node:test + vitest (ui, runtime) + cargo test
.github/workflows/        ci.yml, release.yml
HANDOFF.md AGENTS.md README.md CHANGELOG.md PRD.md (copy of this file)
```

Keep `install.ps1` and `uninstall.ps1` only as dev helpers. The NSIS installer is the product.

---

## 13. Milestones (do them in order and pass each gate)

**M0: Setup.**
- `git checkout -b version-2` and set the git identity.
- Copy this PRD into the repo as `PRD.md`.
- Unzip `livery-ui-source.zip` into `ui/`.
- Install the Rust toolchain if it's missing (`rustup` is already on this PC under `.cargo` and `.rustup`).
- **Gate:** `npm test` shows the v1 baseline of 15/15. `cd ui && npm ci && npm run build` passes.

**M1: Rename and brand.**
- Rename PrismDeck to Livery everywhere (§3).
- Add the icons from `D:\Livery\logo`.
- Migrate the data folder to `%APPDATA%\Livery`.
- **Gate:** `rg -i prismdeck` matches only the migration shim and CHANGELOG.

**M2: Tauri shell.**
- Window, tray, single instance, close-to-tray, autostart, hotkey, engine sidecar supervision, token auth, logs.
- **Gate:**
  - Kill the engine from Task Manager and it restarts within 2 s.
  - A second launch focuses the existing window.
  - Closing the window leaves apps themed.
  - Quit leaves no `livery*` processes.

**M3: Studio wired to real data.**
- Replace every mock in `ui/src/store.tsx` with API calls, using SSE for live updates.
- **Gate:** every screen shows real apps, real Wallpaper Engine data (including the empty state on this PC) and real perf numbers.

**M4: Theme engine v2, Smart Mode and Tweaks** (§6).
- **Gate:** for each running app below, every role is themed: background, sidebar, composer, search, task panel. Code stays readable. Take before and after screenshots via CDP `Page.captureScreenshot`.

**M5: Performance overhaul** (§1 root causes, §9).
- **Gate:** `scripts/perf-check.ps1` passes every budget, and the report is saved.

**M6: Corner panel and genie in hosts** (§7).
- **Gate:**
  - The genie opens and closes smoothly in ChatGPT/Codex, Kimi, the Claude Glass Window, DeepSeek and Ollama.
  - The CSP fallback is verified on at least one host.
  - Uploads appear in the panel.

**M7: Wallpapers** (§8).
- **Gate:**
  - Import works on this PC, including the stale-config and empty-workshop cases.
  - Subscribing to one free workshop wallpaper, **only if the owner agrees**, imports it automatically.
  - Uploads are validated in both the UI and the engine.
  - A video wallpaper pauses when its app is minimized (CPU drops to ~0).

**M8: Logos and app detection** (§10).
- **Gate:** the Apps screen matches `screens/05-apps.png` with real statuses.

**M9: Installer, updater and CI** (§11).
- **Gate:**
  - `npm run release:local` produces the setup exe at ≤ 300 MB.
  - A clean install on this PC launches with no errors.
  - Uninstall is clean.
  - Update test: build v2.0.0-rc.1, install it, publish a **draft or pre-release** v2.0.0-rc.2 (ask the owner before publishing anything public), and confirm the installed app updates itself.

**M10: Live verification on this PC** (§14).

**M11: Ship.**
- Update `HANDOFF.md`, `README.md` and `CHANGELOG.md`.
- Open a PR `version-2` → `main` with the perf report and screenshots.
- Merge only after §14 is all green.
- Tag `v2.0.0` so CI publishes the release. Ask the owner for a final OK before the public release.

---

## 14. Acceptance checklist (all must be true; tick in the PR)

**Launch and stability**
- [ ] Installer installs without admin. Livery launches in under 1.5 s with no console windows, errors or crashes.
- [ ] Closing the window keeps Livery in the tray and apps stay themed. Quit cleans up every process and style.
- [ ] A 2-hour soak with 5 apps themed: no memory growth over 50 MB, no errors in the logs, no engine restarts.
- [ ] Sleep/resume, monitor plug/unplug and DPI change: everything recovers by itself.

**Apps tested live on this PC** (launch each; don't close any the owner is using)
- [ ] ChatGPT desktop and Codex: background, sidebar, composer, search, **right task output panel** themed; genie works.
- [ ] Claude (Glass Window via Edge `--app`, with the native Claude.exe left untouched): themed after the owner signs in himself. **Never automate the Cloudflare check.**
- [ ] Kimi: no full-screen blur bug. Sidebar, main and chat input are themed.
- [ ] DeepSeek: themed.
- [ ] Ollama app via WebView2 9229, or Open WebUI: themed. If spawning from your shell fails (the known Go/Wails error in `HANDOFF.md`), launch via the patched Start Menu shortcut with `explorer.exe`.
- [ ] Antigravity: themed without killing the session you're running in.
- [ ] Turning Livery off returns every app to its exact original look with no reload.

**Features**
- [ ] All 40 themes apply correctly in at least ChatGPT and Kimi, with screenshot evidence.
- [ ] Every tweak in §6.3 visibly works and undoes.
- [ ] Wallpaper Engine import behaves as in §8.1 on this PC. Uploads under 2560×1440 are rejected with the exact message.
- [ ] Uploads show in Studio and in the corner panel.
- [ ] The corner panel matches `screens/10–13`: "Livery" centered in the footer, the genie in and out, Esc and the hotkey work.

**Performance and delivery**
- [ ] Every budget in §9 passes, and `perf-report.md` is attached.
- [ ] The setup exe is ≤ 300 MB and auto-update was verified with a pre-release.
- [ ] `npm test`, `ui` tests, `runtime` tests and `cargo test` all pass, and CI is green.
- [ ] The README has the download button and docs. `HANDOFF.md` is updated.

---

## 15. Things to avoid (they caused v1's problems)

- Animated or full-screen `filter: blur`, or nested `backdrop-filter`.
- Pushing CSS on every input event, or polling faster than every 15 s.
- Broad attribute selectors like `[class*="sidebar"]` without a role check.
- Rendering Dither or WebGL backgrounds inside host apps. Those are Studio only.
- Any approach that edits app files, bypasses Cloudflare/CAPTCHA, or relaunches apps without asking.
- Leaving the old C# host, VBS launchers or `.prismdeck-data` behind after migration.
