# Livery — End-to-End Engineering Handoff & System Manual

> **MANDATORY PROTOCOL FOR ALL AI AGENTS & DEVELOPERS**
>
> 1. **READ THIS ENTIRE FILE FIRST** before planning, editing, or running commands in this repository.
> 2. **ALWAYS UPDATE `HANDOFF.md` BEFORE FINISHING YOUR WORK** (append to *Section 8: Session Log*, update *Section 9: Current State*, and update *Section 10: Next Priorities*). Every commit touching application behavior MUST keep `HANDOFF.md` in sync so the next agent stays 100% in the loop.
> 3. **GIT IDENTITY:** Local git author MUST stay `ALLGASSNOBREAKSS <137570698+AllGASSNOBREAKSS@users.noreply.github.com>`. Never commit or push under legacy names (such as `Feylo`).
> 4. **SAFETY INVARIANTS:**
>    - **Zero-ASAR / Zero Binary Modification:** NEVER unpack, modify, or overwrite any host app's `app.asar`, signed EXE, or WindowsApps MSIX package. All visual enhancement is strictly runtime injection over official DevTools/WebView2 debug protocols or the MV3 browser extension.
>    - **Protect Active Host Sessions:** Never force-kill `Antigravity.exe` when running inside an Antigravity agent session.

---

## 1. Plain-English Overview ("If You Have Zero Context, Start Here")

**Livery** (`https://github.com/AllGASSNOBREAKSS/livery`) is a Windows + cross-platform **AI Workspace & Dashboard Enhancer** built from the ground up with **zero npm dependencies** (pure Node.js >= 22 + self-contained C# 5 Edge WebView2 host + Chromium MV3 Extension).

It began as a generalized evolution of `HaydernCenterpoint/Antigravity-Enhanced` (which only themed Antigravity). Livery brings frosted glass UI, custom image/video/Windows-Desktop-Acrylic wallpapers, brightness & matte film controls, **Search / Prompt Bar transparency**, and 18 full-workspace themes across **13+ AI desktop apps and web dashboards**:

- **Antigravity & Antigravity IDE** (plus Swarm sidecar iframes)
- **ChatGPT Desktop & OpenAI Codex** (`OpenAI.Codex` MSIX `ChatGPT.exe` + `chatgpt.com`)
- **Claude** (`claude.ai` Chromium Glass Window; preserves native `Claude.exe` cleanly)
- **Kimi** (`kimi.com` / `kimi.moonshot.cn` Chromium Glass Window + desktop fallback)
- **DeepSeek** (`DeepSeek Harness.exe` + `chat.deepseek.com`)
- **OpenCode** (`OpenCode.exe` + `localhost:4096`)
- **Hermes** (`Hermes.exe`)
- **Ollama & Open WebUI** (`ollama app.exe` via WebView2 CDP + `localhost:3000`/`8080`)
- **Cursor**, **Google Gemini & AI Studio**, **xAI Grok** (`Grok Bot.exe` + `grok.com`)

---

## 2. Motive, Product Goals & Design Philosophy

1. **Universal Aesthetic Upgrade Without Risk:** AI chat/IDE apps look flat, opaque, and inconsistent. Modifying `app.asar` breaks app signatures, auto-updates, and Electron integrity fuses. Livery injects purely in-memory at runtime so uninstalling or toggling off immediately restores the original app bit-for-bit.
2. **Search / Prompt Bar Transparency First:** Users spend 90% of their time looking at the main chat canvas and prompt composer (`New chat`, `Ask anything...`). Every platform rule explicitly clears full-viewport opaque wrappers while upgrading the prompt box with `backdrop-filter: blur(...) saturate(...)`, configurable opacity, corner radius, and holographic/specular/neon/minimal borders.
3. **Custom Backgrounds + Brightness & Matte Control:** Supports PNG/JPG/WebP/GIF/AVIF/MP4/WebM/MKV uploads up to **512 MiB**, blurred live **Windows Desktop Wallpaper (Acrylic)** (`__desktop__`), Steam Wallpaper Engine `.pkg` scene/video extraction, and independent sliders for **Opacity**, **Blur**, **Brightness**, **Matte Film Overlay**, **Dim Scrim**, **Vignette**, and **Saturation**.
4. **Full Dashboard Themes (Not Just Boxes):** Combines 18 themes (14 dark + 4 light) with preset-tinted scrims, radial aurora gradients, scrollbars, selection colors, and per-platform CSS variable overrides (`--vscode-*`, `--bg-000..300`, `--color-background-surface-*`, etc.).
5. **Fast Native App & Background Persistence:** Compiled directly with Windows' built-in `.NET Framework 4.x csc.exe` into `dist/Livery.exe` (~44 KB) in **~0.2 seconds** (instead of 20-30 min Electron/Tauri installers). Lives in the **Windows System Tray (`NotifyIcon`)** and **Windows Background Processes** when closed unless quit completely or configured otherwise.

---

## 3. End-to-End Architecture & Data Flow

```text
User double-clicks Livery.exe (or Windows Startup runs start-livery-silent.vbs)
  │
  ├─► C# 5 Native Host (src/desktop/native-app.mjs -> dist/Livery.exe)
  │     ├─ Calls EnsureBackend(): spawns hidden `node.exe cli/studio.mjs --port 19430` if down
  │     ├─ Single-instance Mutex (`Local\LiveryStudioSingleInstance`) + AllowSetForegroundWindow(-1)
  │     ├─ Initializes Edge WebView2 pointed at `http://127.0.0.1:19430/?desktop=1`
  │     └─ Creates System Tray NotifyIcon (Open Studio / Sync Dashboards / Quit Completely)
  │          └─ On X close (if closeDaemonOnExit == false): hides to Tray & Background
  │
  └─► Background Daemon (cli/studio.mjs -> sidecars/daemon/main.mjs)
        ├─ ConfigStore (src/config/store.mjs) ◄──► .livery-data/config.json + custom.css
        ├─ WallpaperVault (src/wallpaper/vault.mjs) ◄──► .livery-data/wallpapers/ + vault.json
        ├─ LiveryServer (src/server/http-server.mjs) on 127.0.0.1:19430
        │     ├─ Serves Studio SPA (`studio/`), 206 Range media streams, SSE `/api/events`
        │     └─ Compiles CSS via `src/themes/compiler.mjs` + `platform-rules.mjs`
        └─ Discovery + Injection Loop:
              ├─ transport.mjs scans:
              │    1. All Electron `DevToolsActivePort` files + MSIX VFS globs
              │    2. `.livery-data/web-profiles/<platform>/DevToolsActivePort` (Edge/Chrome Glass)
              │    3. Known fixed ports (`9229` Ollama WebView2, `9333` ChatGPT/Codex MSIX)
              ├─ injector.mjs maintains WebSocket CDP connections:
              │    ├─ Installs `Page.addScriptToEvaluateOnNewDocument` so navigations stay styled
              │    ├─ Sends `runtimeJs` (`src/runtime/livery-runtime.js`) + `runtimePayload` JSON
              │    └─ Watches Swarm sidecar iframes separately with `compileSwarmCss`
              └─ In-Page Runtime (`src/runtime/livery-runtime.js`):
                   ├─ Strictly Trusted-Types-safe DOM creation (ZERO innerHTML)
                   ├─ Sets `data-livery="on"`, `data-livery-wallpaper="on"`, `data-livery-platform="<id>"`
                   ├─ Fetches media as `blob:` URL (bypasses strict app CSPs like `dsh-app://`, `oc://`, `app://`)
                   ├─ Renders `#livery-wallpaper-root` (`z-index: -1`: aura + media + brightness/matte scrim)
                   └─ Renders Shadow DOM floating Orb + Quick Drawer (`Ctrl+Shift+Alt+P`)

Web Browsers (Chrome/Edge tabs) without `--remote-debugging-port`:
  └─► Companion MV3 Extension (`extension/background.js` + `content.js`)
        ├─ Polls `/api/runtime/payload` & listens via background relay
        └─ Converts wallpaper media to `data:` URLs in the service worker to bypass page CSP
```

---

## 4. Complete Repository File Map

| File / Directory | Purpose & Notes |
| --- | --- |
| `package.json`, `plugin.json`, `hooks.json` | ESM package (`"type": "module"`), plugin descriptor, hook hooks |
| `HANDOFF.md`, `AGENTS.md`, `README.md`, `INSTALL_AGENT.md`, `CHANGELOG.md` | Living handoff doc, repo agent rules, README, quick install guide |
| `install.ps1`, `install.cmd`, `uninstall.ps1`, `uninstall.cmd` | One-click Windows PowerShell/Batch installers & clean restorers |
| `cli/studio.mjs` | Daemon entrypoint (`--port`, `--open`, `--shutdown`) with non-fatal exception guards |
| `cli/desktop-app.mjs` | Native exe builder (`--build-only`), shortcut creator, and Studio launcher |
| `cli/install-plugin.mjs` | Copies plugin to `~/.gemini/config/plugins/livery`, builds `.exe`, patches shortcuts & autostart |
| `cli/autostart.mjs`, `cli/platforms.mjs`, `cli/inject.mjs`, `cli/remove.mjs` | Windows startup toggle, platform scanner, one-shot injector & cleaner |
| `sidecars/daemon/main.mjs` | Long-running loop: lockfile, HTTP server, `fs.watch`, CDP burst/steady reconcile |
| `src/config/paths.mjs`, `schema.mjs`, `store.mjs` | `.livery-data` path resolution, validation, clamping, CSS/font sanitization, atomic JSON writes |
| `src/platforms/registry.mjs` | Canonical definitions for all 13 platforms (exe paths, globs, MSIX, URL/title matchers, fixed ports) |
| `src/platforms/detector.mjs` | Exe resolution (`existsSync` + MSIX `lstatSync`), running check, CDP + Chromium Glass App launcher |
| `src/cdp/transport.mjs` | Target eligibility (`https`, `app://`, `dsh-app://`, `oc://`, `file://`), Swarm target guard, port discovery |
| `src/cdp/injector.mjs` | WebSocket CDP session manager (`inject`, `reconcile`, `removeFromAllEndpoints`) |
| `src/themes/presets.mjs` | 18 curated presets (14 dark: `aether-quantum`, `solaris-neon`, `tokyo-night`, `cyberpunk`, etc.; 4 light) |
| `src/themes/platform-rules.mjs` | Per-platform surface transparency & prompt-bar CSS rules |
| `src/themes/compiler.mjs` | Theme + wallpaper filter + scrim + search bar + custom CSS compiler (memoized LRU cache) |
| `src/runtime/livery-runtime.js` | Trusted-Types-safe in-page backdrop, `blob:` loader, and Shadow DOM Quick Panel (`Ctrl+Shift+Alt+P`) |
| `src/wallpaper/*.mjs` | Vault manager, Windows acrylic wallpaper reader, Wallpaper Engine discovery, Scene `.pkg` extractor, ffmpeg video optimizer |
| `src/autostart/windows-autostart.mjs` | Registry `HKCU\...\Run`, Startup `.lnk`, VBS launchers, shortcut CDP wrappers + full JSON backup/restore |
| `src/desktop/icon-gen.mjs`, `native-app.mjs` | Programmatic ICO generator + C# 5 WebView2 + System Tray host |
| `src/server/http-server.mjs` | Zero-dep HTTP server + SSE + 512 MiB binary upload + 206 streaming |
| `studio/` (`index.html`, `styles.css`, `i18n.js`, `app.js`) | 5-tab Control Studio (`AI Platforms`, `Search Bar & Themes`, `Wallpapers & Acrylic`, `Custom CSS`, `Startup & Control`) |
| `extension/` (`manifest.json`, `background.js`, `content.js`, `popup.*`) | MV3 companion browser extension |
| `test/*.test.mjs` | `node --test` unit/integration suite (`npm test`) |

**Local Runtime Artifacts (gitignored / not committed):**
- `.livery-data/` (`config.json`, `custom.css`, `livery.lock`, `desktop-app.pid`, `desktop-window.json`, `backups/autostart-shortcuts.json`, `bin/`, `wallpapers/`, `web-profiles/`, `webview2-profile/`)
- `dist/Livery.exe`
- `launch-with-livery.vbs`, `start-livery-silent.vbs`

---

## 5. HTTP Daemon API Reference (`http://127.0.0.1:19430`)

- `GET /`, `/styles.css`, `/app.js`, `/i18n.js`, `/assets/*` — Studio SPA & static assets
- `GET /api/health` — `{ ok, app, version, pid, port, studioUrl, extensionDir, cdpStatus }`
- `GET /api/events` — Server-Sent Events (`connected`, `config-updated`, `vault-updated`, `we-updated`)
- `GET /api/runtime/payload` — Current sanitized config, compiled CSS, vault list, desktop wallpaper status, `runtimeJs`
- `GET /api/platforms` — Live platform detection status (`cdp-ready`, `running-no-cdp`, `installed`, `web-extension`)
- `POST /api/platforms/:id/launch` — Launches desktop CDP or Chromium Glass App window (body `{ restart, webMode }`)
- `POST /api/platforms/:id/toggle` — Enable/pause Livery on a specific platform
- `PATCH /api/config`, `PUT /api/config` — Deep-merge partial config updates & trigger immediate CDP sync
- `POST /api/config/reset`, `GET /api/config/export`, `POST /api/config/import`
- `PUT /api/custom-css` — Save & hot-reload sanitized custom CSS
- `GET|HEAD /api/desktop-wallpaper` — Serves Windows Desktop Acrylic wallpaper image
- `GET /api/wallpapers`, `POST /api/wallpapers/upload` (512 MiB raw stream), `POST /api/wallpapers/install`, `GET|HEAD /api/wallpapers/:id/media` (supports `?thumb=1` & HTTP `206` Range), `DELETE /api/wallpapers/:id`, `POST /api/wallpapers/:id/convert-video`
- `GET|POST /api/we/scan`, `POST /api/we/lookup`, `GET /api/advisor` — Steam Wallpaper Engine & hardware advisor
- `GET /api/autostart`, `POST /api/autostart/enable`, `POST /api/autostart/disable`
- `POST /api/cdp/sync`, `POST /api/cdp/burst`, `POST /api/cdp/remove`
- `POST /api/studio/open`, `POST /api/daemon/shutdown`

---

## 6. Platform Compatibility Matrix & Critical Engineering Gotchas

| Platform | Transport / Launch Strategy | Verified Selectors & Known Quirks |
| --- | --- | --- |
| **Antigravity & Antigravity IDE** | `electron-cdp` (`--remote-debugging-port=0`) | Clears `.monaco-workbench`, `--vscode-editor-background`, `.agy-shell`, `.surface-composer-card`; injects Swarm iframes safely without touching IDE code. |
| **ChatGPT & OpenAI Codex** | `electron-cdp` (`--remote-debugging-port=9333`) + Web | **Critical:** `OpenAI.Codex` MSIX (`ChatGPT.exe`) loads `app://-/index.html` and stores data under `AppData\Roaming\Codex\web\Codex`. Port `0` fails discovery under MSIX, so fixed port **9333** is required and both `ChatGPT.exe` + `codex.exe` must be stopped before relaunch. Clear `.bg-surface`, `[class*="app-shell-main"]`, `[class*="bg-background-composer"]`; style `[class*="ComposerLayoutBody"]`. |
| **Claude** | `chromium-glass-app` (`msedge.exe --app=https://claude.ai --remote-debugging-port=0`) + Extension | **Critical:** `Claude.exe` / `claude-desktop.exe` hard-crashes with `"refusing to start — a debugging or network-override switch is present on the command line."` Therefore `blocksRemoteDebugFlag: true` prevents shortcut/CLI flag injection. Auth page in fresh profile may show Cloudflare Turnstile (never automate/bypass — user signs in directly). |
| **Kimi** | `chromium-glass-app` (`--app=https://kimi.com --remote-debugging-port=0`) + `Kimi.exe` | **Critical:** `.app` has class `has-sidebar`, so NEVER match `[class*="sidebar"]` generically or the whole screen blurs. Target `.sidebar`, `.next-sidebar`, `.main`, `.layout-content`, `.chat-editor-input-wrap`, `.chat-input`. |
| **DeepSeek Harness** | `electron-cdp` (`dsh-app://app/`) | Custom Vite CSS modules (`_frame`, `_centerCol`, `_emptyTabHost`, `_composerSeat`, `_scrollBody`, `_sidebarCol`, `_card`). `*-app://` whitelisted in `transport.mjs`. |
| **OpenCode** | `electron-cdp` (`oc://renderer/index.html`) | Clear `.bg-v2-background-bg-deep`, `.bg-v2-background-bg-base`, `[data-component="tabs"]`; note `opencode.exe` CLI binary differs from desktop `OpenCode.exe`. |
| **Hermes** | `electron-cdp` (`file://...`) | Forces `body` `oklab` background override + clears `[data-glass-opaque]` & `[class*="bg-(--ui-chat-surface-background)"]`. |
| **Ollama & Open WebUI** | `webview2-cdp` (`9229`) + Extension | Sets `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9229`. **Quirk:** Spawning `ollama app.exe` from non-interactive agent shells can hit Go/Wails `"Failed to start: Unable to init instance: Unspecified error"` (`%LOCALAPPDATA%\Ollama\app.log`); works cleanly from normal interactive Windows desktop / patched Start Menu shortcut. |
| **Cursor / Grok Bot / Gemini** | `electron-cdp` / `chromium-glass-app` | Registry + selectors wired; Gemini opens via Glass Window `gemini.google.com` or Chrome Extension. |

**Windows & Toolchain Quirks:**
1. **C# 5 Compiler Constraint:** `.NET Framework 4.x csc.exe` supports C# 5 ONLY. Never use `?.`, `$""`, or `=>` properties in `NATIVE_HOST_CS_SOURCE`.
2. **MSIX `WindowsApps` Reparse Points:** `fs.existsSync()` returns `false` on `AppExecutionAlias` stubs (`claude-desktop.exe`, `chatgpt-desktop.exe`); `detector.mjs` uses `fs.lstatSync()` fallback and launches via `cmd.exe /c start ""`.
3. **Background Process Job Objects in Automated Shells:** Commands run inside agent shells get killed when the transient job ends; launching via `explorer.exe` / Windows Startup VBS detaches from agent job objects.

---

## 7. Complete Changelog: What Was Built, Changed, and Removed

### Built From Scratch
- Complete `Livery` codebase across 65+ files (`package.json`, CLI tools, HTTP/SSE daemon, CDP engine, 18-theme CSS compiler, Trusted-Types runtime, Wallpaper Vault + Desktop Acrylic + Steam Workshop extractor, C# 5 WebView2 + System Tray Windows app, Windows startup/shortcut manager, MV3 extension, PowerShell/Batch installers, and 15 `node:test` tests).

### Changed During Verification & Bugfixing
- **Git Author Fixed:** Replaced legacy `Feylo` config with `ALLGASSNOBREAKSS <137570698+AllGASSNOBREAKSS@users.noreply.github.com>`.
- **Named Routes & Vault Methods Reconciled (`http-server.mjs`):** Aligned upload/install/optimize endpoints with actual `WallpaperVault` signatures and `detectHardwareProfile` exports.
- **Monaco/VSCode Workbench Transparency (`platform-rules.mjs`, `bb7e921`):** Cleared opaque `.monaco-workbench` & `--vscode-*` surfaces for IDE windows without breaking editor text or xterm terminals.
- **Custom Electron Scheme Targeting & DeepSeek Rules (`transport.mjs`, `platform-rules.mjs`, `15ca335`):** Whitelisted `dsh-app://` and `*-app://` targets, added DeepSeek Harness CSS module rules, and balanced Studio `Wallpapers & Acrylic` sliders into a 3+3 grid with ARIA `role="tab"`.
- **Multi-Platform Launch & Visibility Fixes (`ff055a9`):**
  - Added `AllowSetForegroundWindow(-1)` + topmost-toggle focus activation in `Livery.exe`.
  - Fixed `ChatGPT` / `OpenAI.Codex` via fixed port `9333`, killing both `ChatGPT.exe` + `codex.exe`, `Codex\web\Codex` port path, and `.bg-surface` / `ComposerLayoutBody` rules.
  - Added **Chromium Glass Window Mode** in `detector.mjs` + `transport.mjs` + `studio/app.js` for `Claude` & `Kimi`.
  - Cleared blocking layers across `OpenCode`, `Hermes`, `Kimi`, and `Claude`.
- **Background System Tray & Full Theme Tinting (`4ce678a` & current):**
  - Added WinForms `NotifyIcon` tray icon + menu in `native-app.mjs`, defaulted `closeDaemonOnExit` to `false` in `schema.mjs` so closing hides Livery to Background + Tray instead of terminating the daemon.
  - Added preset-tinted scrims, radial auroras, custom scrollbars, selection tint, ChatGPT `bg-background-composer` + `app-shell-main`, and Kimi `.app.has-sidebar` blur fix.
  - Created `HANDOFF.md` and `AGENTS.md`.

### Deliberately Removed / Excluded (Never Re-Introduce)
- **Removed any `app.asar` or binary-patching codepaths:** Kept 100% non-destructive CDP + extension injection only.
- **Excluded `Claude` from `--remote-debugging-port` CLI/shortcut wrapping (`windows-autostart.mjs`, `registry.mjs`):** Prevents crashing native Claude Desktop.
- **Removed C# 6+ syntax (`?.`)** from `NATIVE_HOST_CS_SOURCE` so `.NET Framework 4.x csc.exe` always builds in <0.3s.
- **Excluded generated `.vbs` wrappers** (`launch-with-livery.vbs`, `start-livery-silent.vbs`) from git tracking via `.gitignore` because they contain machine-specific paths.

---

## 8. Session Log (Append Every Session)

- **2026-11-27 / 2026-11-28 (Initial Build + Stress Testing + Background Tray + Handoff)** — Author: Antigravity Agent
  - Commits: `8b2638a`, `5244183`, `4b4c81a`, `bb7e921`, `15ca335`, `ff055a9`, `4ce678a`, plus current comprehensive `HANDOFF.md` & `AGENTS.md` update.
  - Verified: `npm test` (15/15 passing), `npm run build:desktop` (`dist/Livery.exe` 44,032 bytes), 60-second multi-platform live mutation stress test, live visual CDP screenshots on `ChatGPT/Codex`, `DeepSeek Harness`, `OpenCode`, `Hermes`, `Kimi`, and `Claude`, plus live `Antigravity` (+ Swarm guards) sync.
  - Known Unverified Gap: `ollama app.exe` WebView2 CDP (`:9229`) failed Go single-instance init inside the non-interactive agent sandbox; needs verification from a direct interactive Windows desktop session.

---

## 9. Current Verified State (As of Latest Update)

- **Tests:** `npm test` -> **15 / 15 passing** (`test/*.test.mjs`).
- **Desktop Executable:** `dist/Livery.exe` compiled and active (`NotifyIcon` System Tray + WebView2 Studio + single-instance focus restore + background persistence).
- **Daemon:** Listens on `http://127.0.0.1:19430` with active config `ui.closeDaemonOnExit: false`, `wallpaper.activeId: "__desktop__"`, synced with plugin folder `C:\Users\huzai\.gemini\config\plugins\livery`.
- **Repo Branch:** `main` (`https://github.com/AllGASSNOBREAKSS/livery`), clean git identity `ALLGASSNOBREAKSS`.

---

## 10. Next Priorities & Agent Session Update Template

### Where Next Agents Should Work Next
1. **Verify Ollama Desktop (`ollama app.exe`) in Interactive Desktop Session:** Confirm WebView2 exposes `--remote-debugging-port=9229` and optionally add automatic parsing of Ollama's internal UI server port from `%LOCALAPPDATA%\Ollama\app.log` as a Glass Window fallback.
2. **Test Logged-In `claude.ai` Conversation Views:** Once authenticated past Cloudflare Turnstile in `.livery-data/web-profiles/claude`, inspect message bubbles, artifact side-panels, and code blocks to refine selectors if any opaque backgrounds remain.
3. **Audit `Cursor.exe`, `Antigravity IDE.exe`, and `Grok Bot.exe` Live Screenshots:** Launch each via Studio and inspect `Page.captureScreenshot` via CDP.
4. **Per-Platform Independent Theme / Wallpaper Overrides:** Allow pinning distinct presets or opacity/blur levels per AI app while keeping a global default.
5. **Auto-Start Scheduled Task Enhancement:** Optionally register a Windows Task Scheduler logon task alongside `HKCU\...\Run\Livery` so the daemon is even easier to inspect in Task Manager / Task Scheduler.

### Runbook Commands
```powershell
npm test                                    # Run all 15 unit/integration tests
npm run build:desktop                       # Compile dist/Livery.exe in ~0.2s
node cli/studio.mjs --port 19430            # Run daemon directly
node cli/desktop-app.mjs                    # Start daemon (if needed) + open Livery.exe
node cli/install-plugin.mjs                 # Re-sync plugin, shortcuts, and autostart
```

### Mandatory Update Template (Copy & Fill When Finishing Your Task)
```markdown
- **YYYY-MM-DD (Short Task Title)** — Agent/Author: <name>
  - **Changed:** <files modified and why>
  - **Added / Removed:** <new modules/features or removed code>
  - **Verified:** <exact test counts, live app checks, screenshots/commands run after final edit>
  - **Open Issues / Next:** <any blockers or next steps discovered>
```

---

## v2 (Livery) Session Log — 2026-11-28 (Claude Code, branch `version-2`)

**Done and verified**
- M0: `version-2` branch, PRD copied, approved UI unzipped to `ui/` (builds), logos/screens copied.
- M1: PrismDeck → Livery rename (`git grep -i prismdeck` hits only CHANGELOG + split-string migration shim); engine moved to `engine/`; data dir is `%APPDATA%\Livery` with one-time v1 migration (`engine/config/paths.mjs`).
- Engine v2: `engine/core.mjs` (LiveryEngine), `engine/cdp/hosts.mjs` (persistent CDP sessions + `livery` binding), `engine/themes/compiler.mjs` (role-based CSS, ≤3 non-nested blur via `[data-livery-blur]`, no animation/filter blur) + `hints.mjs`, `engine/server/http-server.mjs` (bearer token, media key, ext key, origin allowlist), `engine/wallpaper/we.mjs` + `render.mjs` (ffmpeg downscale/pre-blur/re-encode, upload size rules), `engine/main.mjs` (`LIVERY_READY` line, rolling logs, ports 19430–19439).
- Runtime: `runtime/` TS → `runtime/dist/livery-runtime.js` (6.5 KB gz): Smart Mode, wallpaper/fx layers, contrast scrim, perf guard, blobs/fonts. Corner panel is still a stub (`runtime/src/panel/mount.ts`).
- Verified live: engine attached to ChatGPT/Codex (9333), tagged 11 surfaces, 2 blur layers, themed correctly (desktop screenshot). `npm test` 27/27.
- Resources: `node scripts/fetch-ffmpeg.mjs` (ffmpeg 9.1 essentials, SHA256 pinned), `node scripts/prepare-resources.mjs` (runtime, 13 fonts, 6 built-ins at 3840×2160), `node scripts/build-engine.mjs` (engine.cjs + node.exe as livery-engine sidecar).
- v1 PrismDeck was shut down with the owner's OK.

**Facts found on this PC**: WE workshop folders are empty; `defaultprojects` hold only shader caches; `myprojects\mygoals` has no media → empty state; both installs' config.json point at removed workshop items (stale notice works).

**Next (in order)**
1. Build Tauri shell: `cd app/src-tauri && cargo build` (lib.rs/engine.rs/win.rs written, never compiled yet). Updater pubkey is in tauri.conf.json; private key at `~/.livery-keys/livery-updater.key` (owner must add as GitHub secret `TAURI_SIGNING_PRIVATE_KEY`; never commit).
2. Engine `--uninstall-cleanup` mode + one-time v1 autostart/shortcut restore (referenced by `installer-hooks.nsh`).
3. Wire `ui/src/store.tsx` to the engine API (`/api/state`, SSE `/api/events?token=`, Tauri `get_engine`).
4. Preact corner panel + genie in `runtime/src/panel/` (M6), extension rebrand + pairing, remove `engine/desktop` C# host and `studio/`.
5. perf-check.ps1, CI workflows, README, installer + update test, live verification per PRD §14.

## Codex continuation — 2026-11-28

### Session log / changelog
- Compiled the Tauri shell, enabling Win32 Security for Job Objects and normalizing Tauri verbatim Windows resource paths before launching Node. Captured engine stderr for diagnosis.
- Added v1 shortcut restoration and installer cleanup entry point. Wired custom title-bar buttons.
- Replaced Studio mock app/config/upload/Wallpaper Engine/perf state with authenticated API + SSE. Added debounced writes, real upload persistence, pairing, startup/update/quit actions, live rescan and explicit relaunch confirmation.

### Current verified state
- Engine tests: 27/27 pass. Studio TypeScript and production build pass.
- Tauri custom-protocol debug build passes and was viewed live in Windows.
- Supervised engine restart measured at 1109 ms. Second launch reuses the existing shell.
- M2 close/quit cleanup and M3 full interaction verification remain pending after rebuilding with the wired Studio.

### Next priorities
1. Finish M2/M3 live interaction checks; then implement the runtime corner panel/genie.
2. Complete perf measurement, installer, extension pairing and CI; audit every PRD acceptance item honestly.
3. Build/install locally. Public release and release-server update proof remain subject to owner approval; never expose the private signing key.
