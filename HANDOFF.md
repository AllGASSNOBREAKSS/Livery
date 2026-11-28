# PrismDeck — Engineering Handoff & Living Architecture Guide

> **MANDATORY AGENT RULE — READ & UPDATE EVERY SESSION**
>
> 1. **Before writing code in this repo**, read this entire `HANDOFF.md` file to understand the build's motive, architecture, platform quirks, and active state.
> 2. **Every time any agent works in this repository**, you **MUST** update `HANDOFF.md` (*Session Log*, *Current Verified State*, and *Next Priorities*) before committing and pushing.
> 3. **Git Identity Requirement:** Local git commits in this repo MUST belong to `ALLGASSNOBREAKSS <137570698+AllGASSNOBREAKSS@users.noreply.github.com>`. Never commit under legacy names.
> 4. **Safety Invariant (Zero-ASAR / Non-Destructive):** Never modify, unpack, or overwrite `app.asar` or signed Electron/MSIX binaries. Never terminate the host Antigravity agent window process when testing.

---

## 1. Motive & Goal of the Build

PrismDeck started from `Antigravity-Enhanced` (`HaydernCenterpoint/Antigravity-Enhanced`) and expands that visual experience into a universal, non-destructive customization & desktop glass engine for **every major AI workspace and dashboard**:

- **Target Platforms (13+):** `Antigravity`, `Antigravity IDE`, `ChatGPT` (`ChatGPT.exe` + `chatgpt.com`), `OpenAI Codex`, `Claude` (`claude.ai` + `Claude.exe`), `Kimi` (`kimi.com` / `kimi.moonshot.cn`), `Ollama & Open WebUI`, `OpenCode`, `DeepSeek` (`DeepSeek Harness.exe` + `chat.deepseek.com`), `Hermes`, `Cursor`, `Google Gemini & AI Studio`, and `xAI Grok`.
- **Core Goals:**
  1. Transform entire dashboards with **custom image / video wallpapers**, **Windows Desktop Acrylic backdrop**, dynamic **brightness**, **matte film overlay**, **dim scrim**, **vignette**, and **theme-tinted ambient aurora**.
  2. Provide a live **Search / Prompt Bar Transparency Engine** (adjustable opacity, frosted backdrop blur, corner radius, holographic/specular/neon/minimal glow borders) across every AI chat input bar.
  3. Include **18 built-in themes** (14 dark + 4 light) + full workspace color-scheme/surface/scrollbar/accent/CSS-variable overrides + custom CSS injection.
  4. Package as a **sub-second-compiled native Windows Desktop App** (`dist/PrismDeck.exe`, ~41 KB C# 5 + Edge WebView2 host) with **System Tray (`NotifyIcon`) background persistence**, Windows Startup auto-launch, dual-launch desktop shortcut wrappers, and a zero-dependency Node.js daemon (`http://127.0.0.1:19430`).

---

## 2. What PrismDeck Actually Does (How It Works)

1. **Daemon & HTTP API Server (`sidecars/daemon/main.mjs`, `src/server/http-server.mjs`):**
   - Runs persistently on `127.0.0.1:19430` (`cli/studio.mjs`).
   - Serves the Studio UI (`studio/`), compiles theme/platform CSS (`src/themes/compiler.mjs`), caches uploaded wallpapers up to **512 MiB** with `206 Range` video streaming (`src/wallpaper/vault.mjs`), extracts Windows Desktop Wallpaper (`src/wallpaper/desktop-wallpaper.mjs`), scans Steam Wallpaper Engine libraries (`src/wallpaper/discovery.mjs`), and broadcasts live updates over SSE (`/api/events`).
   - Polls and watches Chromium/Electron `DevToolsActivePort` files (`src/cdp/transport.mjs`) + explicit fixed debug ports + Chromium Glass App profiles, keeping `PrismInjector` (`src/cdp/injector.mjs`) synchronized across all open targets.
2. **Universal In-App Runtime (`src/runtime/prism-runtime.js`):**
   - Trusted-Types-safe DOM injector (zero `innerHTML` usage).
   - Creates `#prismdeck-wallpaper-root` (`aurora` + `media` img/video + `scrim` vignette/matte/dim) and `#prismdeck-theme-css`, plus a Shadow DOM floating Quick Panel (`Ctrl+Shift+Alt+P` / bottom-right PrismDeck orb).
   - Fetches media blobs cleanly over localhost or via background-script data URLs in the MV3 extension (`extension/`) to bypass restrictive site CSP headers.
3. **Dual Launch + Chromium Glass Window Mode (`src/platforms/detector.mjs`):**
   - Electron apps that allow debugging flags (`Antigravity`, `OpenCode`, `DeepSeek Harness`, `Hermes`, `Cursor`, `Grok Bot`) are launched with `--remote-debugging-port=0`.
   - Store/MSIX `OpenAI.Codex` / `ChatGPT.exe` is launched with explicit `--remote-debugging-port=9333` so port discovery never misses MSIX VFS `DevToolsActivePort` paths.
   - Platforms whose Electron fuses forbid `--remote-debugging-port` (`Claude.exe`) or pure web dashboards (`Kimi`, `Gemini`) open cleanly in **Chromium Glass Window Mode** (`msedge.exe` / `chrome.exe` `--app=<url> --user-data-dir=.prismdeck-data/web-profiles/<id> --remote-debugging-port=0`), giving them dedicated frameless windows with instant CDP glass injection without breaking native desktop binaries.
4. **Native Windows WebView2 Desktop App + System Tray (`src/desktop/native-app.mjs`):**
   - Written in self-contained C# 5 compiled via `.NET Framework 4.x csc.exe` in ~0.2s (no Electron/Tauri bloat).
   - Runs WebView2 over `http://127.0.0.1:19430/?desktop=1` with single-instance focus restoration (`AllowSetForegroundWindow` + topmost toggle), auto-spawns the Node daemon (`EnsureBackend`) if stopped, and hosts a Windows **System Tray `NotifyIcon`** (*Open Studio*, *Sync All Dashboards*, *Quit Completely*).
   - When `ui.closeDaemonOnExit` is `false` (default), closing the window hides PrismDeck to the Windows System Tray & Background Processes while keeping CDP injection live across all dashboards.

---

## 3. Codebase Map

| Path | Role |
| :--- | :--- |
| `cli/studio.mjs` | Daemon entrypoint (`--port`, `--open`, `--shutdown`) |
| `cli/desktop-app.mjs` | Build (`--build-only`), shortcut creation (`--shortcut`), and launcher |
| `cli/install-plugin.mjs` | Installs plugin files, builds `dist/PrismDeck.exe`, creates shortcuts, enables autostart |
| `cli/autostart.mjs`, `cli/platforms.mjs`, `cli/inject.mjs`, `cli/remove.mjs` | Autostart, platform probe, manual CDP inject & strip CLIs |
| `sidecars/daemon/main.mjs` | Background orchestrator (HTTP server + `fs.watch` + `PrismInjector` + burst loop) |
| `src/config/paths.mjs`, `schema.mjs`, `store.mjs` | Config defaults, validation/clamping, CSS/font sanitization, atomic JSON store |
| `src/platforms/registry.mjs`, `detector.mjs` | Canonical 13-platform registry, WindowsApps MSIX alias probe (`lstatSync`), Glass Window + CDP launcher |
| `src/cdp/transport.mjs`, `injector.mjs` | Port file discovery, `web-profiles` & fixed port scanning (`9229`, `9333`), WebSocket CDP session reconciler + Swarm guard |
| `src/themes/presets.mjs`, `platform-rules.mjs`, `compiler.mjs` | 18 themes, per-platform CSS selectors, search bar glass compiler, preset-tinted scrims & scrollbars |
| `src/runtime/prism-runtime.js` | Trusted-Types-safe in-page backdrop + Shadow DOM HUD |
| `src/wallpaper/*.mjs` | Media vault, ffmpeg eco-optimizer, Windows acrylic desktop capture, Steam Workshop & `.pkg` extractor |
| `src/desktop/icon-gen.mjs`, `native-app.mjs` | Multi-size PNG-in-ICO builder + C# 5 WebView2 + System Tray host (`dist/PrismDeck.exe`) |
| `src/autostart/windows-autostart.mjs` | `HKCU\...\Run\PrismDeck`, Startup `.lnk`, VBS wrappers, reversible shortcut patching (`backups/autostart-shortcuts.json`) |
| `studio/` (`index.html`, `app.js`, `styles.css`, `i18n.js`) | 5-tab Control Studio UI |
| `extension/` (`manifest.json`, `background.js`, `content.js`, `popup.*`) | MV3 companion browser extension (CSP-safe data-URL media relay) |
| `test/*.test.mjs` | `node --test` suite (`npm test`) |

---

## 4. Platform Engineering Notes & Critical Gotchas

- **C# 5 Only in `src/desktop/native-app.mjs`:** Built-in `csc.exe` uses C# 5. **Never** use `?.` null-conditional operators, string interpolation `$""`, or expression-bodied members inside `NATIVE_HOST_CS_SOURCE`.
- **Claude Desktop (`Claude.exe` / `claude-desktop.exe`):** Hard-blocks debug switches (`"Claude: refusing to start — a debugging or network-override switch is present on the command line."`). Marked `blocksRemoteDebugFlag: true` so `windows-autostart.mjs` NEVER patches Claude shortcuts and Studio launches `https://claude.ai` in Edge/Chrome Glass Window mode.
- **ChatGPT & OpenAI Codex (`OpenAI.Codex` MSIX `ChatGPT.exe`):** AppExecutionAlias `chatgpt-desktop.exe` renders at `app://-/index.html` and uses `.bg-surface`, `[class*="app-shell-main"]`, `[class*="bg-background-composer"]`, and `[class*="ComposerLayoutBody"]`. Passing `--remote-debugging-port=0` hides the port inside MSIX VFS; **must pass explicit `--remote-debugging-port=9333`** (`defaultDebugPort: 9333`). Stop both `ChatGPT.exe` and `codex.exe` before relaunching.
- **DeepSeek Harness (`DeepSeek Harness.exe`):** Loads `dsh-app://app/` with Vite hashed CSS module classes (`_frame`, `_centerCol`, `_emptyTabHost`, `_composerSeat`, `_scrollBody`, `_sidebarCol`, `_card`). Custom `*-app://` schemes are whitelisted in `isEligibleTarget`.
- **OpenCode (`OpenCode.exe`):** Loads `oc://renderer/index.html` with `.bg-v2-background-bg-deep`, `.bg-v2-background-bg-base`, `[data-component="tabs"]`, and `form[class*="prompt-input"]`.
- **Hermes (`Hermes.exe`):** Applies `oklab` background on `body` + onboarding overlay `[data-glass-opaque]`. Overridden via higher-specificity rules and `--translucency-glass-keep: 18%`.
- **Kimi (`kimi.com`):** `.app` carries class `has-sidebar`, so NEVER match `[class*="sidebar"]` generically for Kimi — only match `.sidebar`, `.next-sidebar`, and `aside`. Clear `.main`, `.layout-content`, and `.chat-editor-input-wrap`.
- **Ollama (`ollama app.exe`):** Uses `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9229`. Note: Go/Wails single-instance initialization can fail if invoked from non-interactive sandboxed subprocesses (`"Failed to start: Unable to init instance: Unspecified error"` in `%LOCALAPPDATA%\Ollama\app.log`); test/launch Ollama from an interactive Windows desktop session or patched Start Menu shortcut.
- **Windows AppExecutionAlias (`WindowsApps\*.exe`):** `fs.existsSync` returns `false` on MSIX reparse points; `resolvePlatformExecutable()` falls back to `fs.lstatSync()`.
- **Windows Job Objects in Automated Shells:** Any daemon started from a transient agent `run_command` terminates if the task/job exits. Normal user execution (`PrismDeck.exe`, `start-prismdeck-silent.vbs`, `HKCU\...\Run\PrismDeck`) runs persistently outside job objects.

---

## 5. Current Verified State & Session Log

### Session History
- **Commits `8b2638a` -> `4b4c81a` -> `bb7e921`:** Scaffolded PrismDeck v2.0.0 repo, core config/theme/CDP/vault/server/extension/C# host modules, README, Windows autostart & shortcut backups, Monaco/VSCode transparency, 14 unit tests passing.
- **Commit `15ca335`:** Fixed custom Electron `dsh-app://` scheme CDP targeting, DeepSeek Harness CSS module transparency, and balanced the Studio `Wallpapers & Acrylic` 3+3 slider grid + ARIA `role="tab"`.
- **Commit `ff055a9`:** Fixed `PrismDeck.exe` focus activation (`AllowSetForegroundWindow`), excluded `claude` from `--remote-debugging-port` shortcut patching, added Chromium Glass App Mode (`Claude` & `Kimi`), fixed `OpenAI.Codex`/`ChatGPT.exe` `:9333` & `.bg-surface` transparency, fixed `OpenCode`/`Hermes`/`Kimi` opaque wrappers, ran a 60-second multi-platform live mutation stress test (`claude`, `kimi`, `opencode`, `hermes`, `chatgpt`), verified 15/15 unit tests.
- **Latest Session (2026-11-27 / System Tray Background Mode + Full Theme Tinting + Handoff Creation):**
  - Added Windows System Tray (`NotifyIcon` + context menu: *Open Studio*, *Sync Dashboards*, *Quit Completely*) and minimize-to-background-tray behavior on window close (`closeDaemonOnExit: false` default) in `src/desktop/native-app.mjs` & `src/config/schema.mjs`.
  - Upgraded `src/themes/compiler.mjs` and `src/themes/platform-rules.mjs` so presets visibly tint scrim gradients, aura radials, scrollbars, selections, ChatGPT/Codex `[class*="bg-background-composer"]` & `[class*="app-shell-main"]`, Claude `--bg-*` variables, and Kimi `.next-sidebar` without blurring the full page (`has-sidebar` fix).
  - Created this `HANDOFF.md` and linked mandatory handoff instructions in `README.md` and `INSTALL_AGENT.md`.

---

## 6. Where To Start & Next Priorities

Run `npm test` (`node --test test/*.test.mjs`) and `npm run studio` (`node cli/studio.mjs --port 19430`) to inspect or extend anything.

**Recommended Next Steps for Future Agents:**
1. **Interactive Ollama + Open WebUI Verification:** Verify `ollama app.exe` WebView2 CDP attachment on port `9229` from a native interactive Windows desktop session (and optionally parse Ollama's UI server port from `%LOCALAPPDATA%\Ollama\app.log` as a Chromium Glass Window fallback if WebView2 port `9229` is unavailable).
2. **Claude Logged-In Workspace Selectors:** Verify `claude.ai` logged-in chat/project/artifact selectors (`prose`, artifact drawer, code blocks) after interactive authentication.
3. **Cursor & Grok Bot Live Visual Audits:** Launch `Cursor.exe` and `Grok Bot.exe` via Studio CDP and inspect computed opaque layers via `Page.captureScreenshot`.
4. **Per-Platform Theme Overrides:** Extend `schema.mjs` and `compiler.mjs` so users can optionally pin different wallpaper/search-bar presets per platform (e.g., `Tokyo Night` on Codex, `Sakura` on Claude, `Emerald` on DeepSeek).
5. **Startup Scheduled Task Option:** Optionally expose a Windows Task Scheduler registration helper in `windows-autostart.mjs` alongside `HKCU\...\Run` so elevated/background daemon visibility in Windows Task Manager is even clearer.
