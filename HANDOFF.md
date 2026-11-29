# Livery v2 engineering handoff

Read this before changing the app. Earlier v1 history and Claude's initial v2 handoff are preserved in `docs/HANDOFF-v1-history.md`; old v1 run commands there are obsolete.

## Safety and identity

- Author commits as `ALLGASSNOBREAKSS <137570698+AllGASSNOBREAKSS@users.noreply.github.com>` on `version-2`.
- Never modify host app files, `app.asar`, signed EXEs or WindowsApps. Use runtime CDP/WebView2 or the Companion.
- Native Claude rejects debugging flags. The owner explicitly chose **open installed Claude by default**. Web Glass is a separate opt-in action. Never claim native Claude is themed.
- Cursor's current production build also rejects debugging switches (verified stderr). It is native-only; launch it normally without flags. Do not try to bypass the application's restriction.
- Preserve active work. The owner approved one Antigravity restart in this session; this agent runs in Codex, not Antigravity. Do not restart the active Codex chat.
- No public release, repository rename, Steam subscription, or secret upload without the owner's approval. The local signing key must never enter Git.

## Architecture

- `app/src-tauri`: Tauri shell, tray, single instance, updater, hotkey, engine supervision and Job Object.
- `engine/main.mjs`: authenticated local API, logs and port selection (19430–19439).
- `engine/core.mjs`: persisted config, per-app looks, media, discovery and runtime bridge.
- `runtime`: TypeScript + Preact, built into one IIFE. Closed shadow-root panel, 56-row WebGL genie, 24-strip and scale fallbacks, roles and capped blur.
- `ui`: approved React Studio wired to the engine with SSE and debounced writes. `extension`: paired MV3 Companion using the same runtime.
- Data: `%APPDATA%\Livery`. Installed program: `%LOCALAPPDATA%\Programs\Livery`. Installer: `app/src-tauri/target/release/bundle/nsis/Livery_2.0.0_x64-setup.exe`.

## Session log / changelog — Codex, 2026-11-28

- Fixed Windows Job Object feature compilation and verbatim resource paths that prevented Node startup. Engine restarted in 1109 ms in an earlier live shell test.
- Wired Studio config, real app statuses, wallpaper library, persisted uploads, per-app themes, startup, pairing, updates and quit. Removed mock data and the obsolete C# host/Studio.
- Implemented the actual in-host corner panel and approved genie math. Added **Full genie animation** to explicitly override Windows reduced-motion preference at the owner's request.
- Fixed early-document injection (documentElement did not exist), missing Runtime.enable binding events, pause/resume reinjection, delayed layout scanning, hidden-animation cancellation and queued clicks during an animation.
- Fixed the empty Wallpaper Engine carousel crash. Added regression tests for real CDP injection, strict Trusted Types, WebGL denial, rapid toggle, pause/resume, navigation, Studio persistence and engine-offline UI.
- Fixed host text contrast rules and bundled media discovery. Added Companion pairing and event/media/upload relay, local release script, CI, draft release workflow and performance/stress scripts.
- Allowed launched dashboards to break out of the engine Job Object so quitting Livery cannot kill host apps. Generated a signed ~55 MB installer and installed it successfully without admin; Start-menu Livery shortcut exists.

## Current verified state

- Engine: 27 tests pass. Runtime: real-browser CDP regression test passes. Studio: real-browser persistence/empty-library/offline test passes. Runtime and UI TypeScript/build pass. Cargo test/build pass (no Rust unit tests currently defined).
- Installed Studio: all seven screens rendered, no JavaScript errors captured, Aurora selection persisted, close-to-tray left the engine ready. Start-menu relaunch tested.
- Live development checks: DeepSeek panel theme and wallpaper changes; Kimi 40/40 themes plus reload and WebGL genie; Ollama and Antigravity panel/genie; Hermes attaches with surface reports. Evidence is local in the current Codex chat's outputs, not uploaded.
- A first stress attempt exposed the rapid close-click issue and test harness URL matching problems; those were corrected. Final visible per-dashboard runs passed: DeepSeek 60.06 s / 18 cycles, Kimi 60.89 s / 18, Ollama 62.16 s / 19, Antigravity 60.58 s / 18, Hermes 61.70 s / 18. Total 305.39 seconds / 91 cycles, zero reported errors. These exercise real panel theme selection and open/close, not chat submission or inference load.
- Installed hidden-renderer release and corner-panel reopening passed, keeping the same engine PID. Hermes survived the installer upgrade. Hidden Studio + engine measured 51.3 MB private working set / 0% normalized CPU in a point sample (two processes); the longer off/on performance comparison is separate.
- ChatGPT/Codex: an older CDP instance had no visible native window and produced black captures. The visible Codex window is PID 26512 and was started without that debug connection. It hosts this chat; do not kill it. Runtime attachment to the old background instance is not visual proof for the current dashboard.
- Earlier Wallpaper Engine scans were empty, but the final scan now finds 268 entries / 256 ready (56 video, 200 scene; 228 low-resolution). No subscription was performed by this agent. A real 4K Wallpaper Engine video was selected through DeepSeek's panel and loaded/played at the runtime's 1920×1080 rendering size. Stale last-used references remain reported correctly.
- Updater signing artifacts exist; no public release/update-server end-to-end test has been done. Full 2-hour soak, monitor/DPI and sleep/resume checks are not yet complete. Full vendor-component lint has existing hook errors in unused imported examples; `lint:app` covers the product screens.

## Commands

```powershell
npm run prepare:resources
npm run build:engine
npm --prefix ui run build
npm run test:all
npm --prefix runtime run typecheck
npm --prefix ui run lint:app
cargo test --locked --manifest-path app/src-tauri/Cargo.toml
npm run release:local
```

`release:local` signs locally using the existing private key file or environment variable, without printing it. Browser regression tests use locally installed Edge. Stress and performance scripts accept an explicit local connection file; never commit that file or expose its bearer token.

## Next priorities

1. Final build installed successfully (installer exit 0). Installed UI verified Claude/Cursor native-only controls and full genie enabled with zero captured errors. Engine file SHA-256 matches packaged source. Installer, updater signature, checksum, verification report and actual genie recording are in this chat's outputs. No release publishing is required for this local installation.
2. Remaining acceptance: visible Codex after this chat can safely be restarted, Companion in a real browser profile, two-hour soak, DPI/sleep/GPU and published updater. Claude/Cursor native theming requires a supported host connection; no bypass is planned.
4. Only after every applicable acceptance gate passes: draft PR, owner-provided GitHub signing secret and public release approval. Do not merge or publish prematurely.

### Follow-up during final verification
- The earlier combined harness selected hidden/stale pages; it must not be treated as a passed run. Use only the five final per-dashboard JSON files for the stress summary.
- Fixed the measured ~330 MB hidden Studio retention with a 15-second renderer release. Studio recreation runs off the Windows event thread. The engine relays `open-studio` directly to the shell so the corner button still works when no Studio SSE listener exists. Performance IPC now counts all Studio WebView descendants.
- Native Claude's WindowsApps alias started background processes without a visible dashboard. Windows registered-app activation presents the real installed window. The launcher now uses the package's AppUserModelID for MSIX and ordinary GUI launch for standalone installs, with no debugging switches.
- Installed clean Quit was verified over a direct target CDP connection: runtime, panel and wallpaper removed; Hermes remained running. An earlier Playwright lifecycle harness lost its target and is excluded. Installed engine recovery after forced termination measured 1203 ms, one restart. The five-minute off/on CPU/private-memory report is saved locally.
- Additional OpenCode (60.6 s / 16 cycles) and Grok (61.9 s / 14 cycles) passed. Six built-in backgrounds loaded and changed in DeepSeek, OpenCode and Antigravity. Cursor's automatic updates interrupted two attempts; its updated production binary then explicitly rejected `--remote-debugging-port`. Added native-only handling instead of repeatedly attempting an unsupported launch.
- Explicit desktop restart now matches installed executable paths, avoiding unrelated CLI processes sharing names such as codex.exe and opencode.exe.
- Final config uses Clear, theme-default wallpaper and full genie animation. The current Codex/ChatGPT session and unverified Antigravity IDE/Gemini integrations stay paused deliberately. Do not relaunch the active Codex chat; quit Codex completely after the chat, then enable and open it from Livery for a separate visual acceptance check.

## v2.1.0 — 2026-11-28 (commit 29a37b4, installed on the owner PC)

- Theming is takeover by default: `runtime/src/takeover.ts` re-declares app tokens, detects regions (nav, content, header, composer, search) from `engine/platforms/adapters/*.mjs` then geometry, sweeps opaque leftovers (`data-livery-clear`), preserves code/menus (`data-livery-keep`) and recolours failing text (`data-livery-ink`). Contrast per region comes from a 32x18 wallpaper luma grid (engine `lumaGrid`).
- Payload has three parts with separate digests (core, wall, panel); wallpaper switches and sliders only send the wall part.
- Seven themes in `shared/themes.ts`; config schema v4 (`backdrop, wallpaper, opacity, blur, dim, perApp{enabled,themeId}`).
- Corner panel is Theme | Wallpaper with a spring open/close (no genie). Studio has Home, Themes, Wallpapers, Apps, Settings.
- Tests: engine 26/26, runtime real-browser test, Studio real-browser test all pass. Installer 53.5 MB, installed silently over v2 (exit 0), engine reports 2.1.0.
- Live audit (`scripts/audit.mjs --connection <file> --matrix --activate`): opacity, seams and composer pass on Antigravity, ChatGPT/Codex, DeepSeek and OpenCode on the themes covered so far; ChatGPT contrast passes. Still failing: some OpenCode and Antigravity text samples (3.5–3.9:1) and warning-coloured toast text. The full 7×2 matrix has not completed on every app.
- OpenCode Desktop quit cleanly (exit 0, no crash dump) three times while the audit was running; not yet explained. Do not relaunch it without the owner.
- The owner limits focus-stealing audits to about 5 minutes per run.

## v2.2.0 — 2026-11-29 (installed on the owner PC)

- **Studio looks:** Settings → Appearance → App look switches between Paddock (default), Cockpit and Swatchbook (ui/src/lib/looks.ts, ui/src/views/shell.tsx). The choice is saved in localStorage `livery:look` and in config `settings.look`. Each look has its own dither, wordmark (Letter3DSwap) and mark (marks.tsx). Icons in app/src-tauri/icons are generated by ui/scripts/icons.mjs (Disc; tray drawing at 16–20 px) and copied to D:\Livery\logo.
- **Corner panel** (runtime/src/panel): ported from the approved previews. It follows the look's skin, shows the app chip and status, has Theme | Wallpaper tabs (7 rows, backdrop switch, current wallpaper with Playing, 8-tile grid, Opacity/Blur/Dim) and the states ready / working / needs you (`panel.attention` from the engine). Tabs and theme rows use their own ARIA keyboard handling, not Ariakit, to keep React out of the injected runtime.
- **Genie:** runtime/src/panel/genie.ts uses 40 ghost strips, a matrix3d per strip, is reversible mid-flight, and exposes `pose(p)` as `__LIVERY__.pose`. In headless Edge, 20 rapid open/close cycles gave a frame p95 of 5.1 ms and 2 of 1287 frames over 16.7 ms (scripts/panel-shots.mjs). This has not been measured on a 60 Hz iGPU with the Performance panel.
- **OpenCode:** recon is in D:\Livery\recon\opencode (scripts/recon.mjs). The adapter is rebuilt from that dump; nav geometry is off because the chat column is not a nav, sticky headers keep a tint, and diff/code/terminal are preserved. The audit passes 42/42 (7 themes × light/dark wallpaper × 1280×800, 1440×900, 1920×1080).
- **Takeover fixes:** tokens apply in hidden windows; sheets are re-adopted when an app replaces adoptedStyleSheets (OpenCode); token prefixes are stripped repeatedly (`--color-v2-text-…`); icon tokens are recoloured; gradient text (`background-clip: text`) is never cleared; the contrast target is 5.2 with a 97th-percentile worst case.
- **Claude Halo / Claude in a Livery window:** dropped from the plan at the owner's request. Claude stays supported as in 2.1 (browser companion).
- **Resources:** idle after install, 0% CPU and 81 MB private memory in total (shell 8 MB, engine 73 MB).
- **Open:** a regression audit for ChatGPT/Codex, Antigravity and Cursor (their windows were closed during this session); Grok's chat page (only its own update dialog was showing); the 2-hour soak; and a published-update test, which needs the owner's approval for a release.

## v2.3.0 — 2026-11-29 (installed, merged to main)

- **Auto-attach** (engine/platforms/auto-attach.mjs): one tasklist call every 4 s. A supported app that opens without the connection is reopened once with it (about 8–10 s from launch to themed, verified with Grok). Apps already open when Livery starts are reopened too (settings.autoAttachRunning, default on). Claude and Cursor are never touched. 10-minute cooldown per app. Only the real engine (main.mjs) runs it; tests and scripts never do.
- **Studio:** Swatchbook is the only look. Fonts: Shadow of the Deads (name) and Coolvetica (text), expected in ui/public/fonts; they are not on the PC yet, so fallbacks are used. Welcome and Terms on first run; Connect Wallpaper Engine (POST /api/we/connect, settings.weConnected); activity grouped Today/Yesterday/Recent/History.
- **Themes:** 10 themes with 4K art in resources/engine/art (scripts/render-theme-art.mjs, run by prepare-resources when missing).
- **Corner panel:** always glass, including the genie ghost. Safe sizing on any screen. The orb stays bottom-right and steps up past buttons. It uses the fonts via font:<id> blobs. Every wallpaper is listed in a virtualized grid.
- **Wallpapers:** GIFs play as looping video. A mismatched aspect is shown whole over a blurred fill. Switching fades to the thumbnail first.
- **Fixes:** var() layout tokens are never replaced (this caused one-letter-per-line messages). The sweep uses 5 ms slices and pauses during scroll/typing. The content text-shadow was removed.
- **Security:** host messages accept only the panel look keys; uploads from pages were removed; media keys are validated as ids. Telemetry (engine/telemetry.mjs) is off until a URL is set (LIVERY_TELEMETRY_URL); download counts come from scripts/download-stats.mjs.

## v2.3.5 — 2026-11-29 (installed, merged to main)

- **Always launch with Livery** (`settings.autoAttach`; Settings → Apps toggle). Every 3 s a tasklist call runs. When an app gets new processes, its main processes are read via CIM. These are excluded: `--type=` helpers, scripts the app runs with its own exe (`--import=`, `.js`/`.cjs` args, MCP entries), npm CLIs that share the name, and children of another main. The app counts as connected when every main has `--remote-debugging-port`, or when its CDP port answers and there is one main. Unconnected must be confirmed on a second check ≥8 s later; then the app is reopened with the flag. There is a 30 s quiet period after a reopen and at most 3 tries. Packaged ChatGPT is closed by process name, because WindowsApps processes hide their path. Verified: a stale Start-menu ChatGPT plus a connected one settled to a single connected instance with one visible window.
- **Corner panel:** grey glassmorphism. The genie ghost uses an opaque grey that matches the glass, so there are no strip lines. The name is in Coolvetica bold; only the logo has a faint glow.
- **Updates:** the endpoint is AllGASSNOBREAKSS/Livery. A missing release file now reads "up to date"; network errors show a plain message. A newer published version installs automatically at startup and restarts; settings in %APPDATA%\Livery are kept.
- **Studio (ui):** the name has no effects; a refined logo turn; glow only on the logo, icons and switches; dark mode (`settings.dark`); activity grouped Today/Yesterday/This week/Older with opaque sticky headers; Terms reduced to four points and shown once; all Wallpaper Engine items always listed.
- **Platforms:** Windows x64 only. The engine depends on WebView2, Windows process APIs, NSIS and Wallpaper Engine; macOS and Linux would need a port, and macOS must be built on a Mac. 32-bit Windows is not built (Windows 11 has no 32-bit edition, and the bundled ffmpeg is x64).

## v2.3.9 — 2026-11-29 (installed, merged to main)

- Auto-attach rule, final version: reopen only when no main process carries `--remote-debugging-port` AND no CDP port answers for the app (confirmed on a second check ≥8 s later). Starting apps, launcher hand-offs and helper copies are left alone. Before relaunching, it waits until every copy of the app's own exe has exited (up to 8 s), because single-instance apps such as ChatGPT drop the flag if an old copy is still alive. The retry counter resets when the user closes the app (not during Livery's own reopen). A connected app that is not themed yet triggers discovery at once; the idle scan is 10 s.
- Verified on the installed build: DeepSeek opened from its normal shortcut was reopened with Livery about 10 s later and themed (Smoke, panel present); ChatGPT themed and was not reopened needlessly.

## v2.4.0 — 2026-11-29: Claude Desktop through the official theme API

- Source studied: f1ymango/prism-themes (MIT, used with the owner's friend's permission). Its page-extension route no longer works on Claude Desktop 6.28899, which loads only Chrome Web Store-signed extensions. Prism deliberately doesn't bypass that, and neither does Livery. What works is Claude Code's official `$.theme.set({ colors, backdrop: { scene, glass }, overrideColorScheme })` plus a `ui.render` Backdrop hook returning `<Svg source>`. The backdrop SVG can't contain images, data: URLs or base64, and is limited to 131,072 characters.
- `claude-plugin/`: a Claude Code plugin (marketplace "livery", plugin "livery-claude"). `hooks/register.tsx` is new. `hooks/make-colors.js` (Anthropic's palette builder), `core/palette.ts` and `core/colors.ts` are copied from Prism with LICENSE-prism-themes. The plugin reads `%APPDATA%\Livery\claude-look.json` at session start and every 2 s (mtime check) and applies it, falling back through the older API shapes.
- `engine/claude.mjs`: `syncClaude` (on every push) writes the look file: theme colours, panel glass, and the wallpaper as a 48×27 rect mosaic blurred by `feGaussianBlur` (about 81 KB). `ensureClaudePlugin` installs the plugin once through the user's Claude Code CLI (`claude plugin marketplace add <resources>/claude-plugin` and `claude plugin install livery-claude@livery`). Verified that installed_plugins.json lists it.
- Scope: Claude's Code tab and panels (palette, glass, backdrop). Claude's chat pages keep Claude's own look. Claude Desktop must be restarted once to load the plugin; that has not been done here, since the owner had Claude open.

## v2.4.2 — 2026-11-29: Claude plugin verified in Claude Desktop

- Claude Desktop 6.28899 runs Claude Code 2.1.330 (`%LOCALAPPDATA%\Claude-Data\claude_pzs8sxrjxfjjc\claude-code\2.1.330\…\claude.exe`) and leaves `~/.claude` plugins to that copy's loader. Validate the plugin with that binary (`claude.exe plugin validate claude-plugin`), not the older CLI on PATH.
- Bug fixed: hook modules must not bind `$` to another name. `const $$ = $` made 2.1.330 reject the module silently. Every call is now written as `($ as unknown as Calls).theme.set(...)`.
- Verified: status shows `engine 2.1.330, shape scene, colorsTaken true, isDrawn true`. The Code session shows the blurred wallpaper and frosted sidebar. The chat tab stays unthemed, because that API doesn't reach it.

## v2.4.4 — 2026-11-29: Livery panel inside Claude, live blur/dim sync

- Claude's plugin UI has no free-floating corner. The Livery panel uses the `AbovePrompt` band: a small "◐ Livery · <theme>" button at the right above the composer, or `/livery`. Open, it shows wallpaper on/off, blur −/+, dim −/+, all themes and all wallpapers (8 per page).
- Presses write `%APPDATA%\Livery\claude-cmd.json` `{n, patch}`. `core.watchClaudeCommands` (fs.watchFile, 250 ms) accepts only themeId (known), wallpaper (known id or 'theme'; `we:` goes through useWallpaper), backdrop, blur, dim and opacity, then applyPatch, so Studio and every corner panel follow.
- The look file now carries `ui` (current values and catalog). The plugin polls every 700 ms. `ensureTimer` restarts polling after a plugin hot reload, because Claude reloads plugins on install/update without a new session.start.
- Wallpaper SVG: the finest grid that fits 124,000 characters (192×108 at q=4 is about 105–116 KB), one `<path>` of horizontal runs per colour. `stdDeviation = max(0.45, blur·cols/1920)` follows Livery's blur, with Livery's opacity and dim applied on top.
- Plugin state atoms must be declared in `claude-plugin/types/index.d.ts` (`interface PluginState`). That file may export only types.
- Verified live: pressing Aurora Borealis in Claude switched Livery's config and repainted Claude. Blur and dim round-trip through Livery's config.
- Claude chat tab: no supported hook. `$.theme.set` is per Claude Code session ("the session's theme"), and the chat tab has none. Desktop's "extensions" are MCP desktop extensions, and page extensions need the blocked dev slot.

## v2.4.7 — 2026-11-29: real corner panel over Claude, sharp wallpaper in Claude Code

- The strip above the prompt and `/livery` are gone. **Corner panel:** `app/src-tauri/src/overlay.rs` creates a transparent "claude-panel" window (`ui/overlay.html` + `ui/src/overlay.ts`).
  - **Ownership and position:** the window is owned by Claude's main window (`Chrome_WidgetWin_1` from `...\claude.exe`, never the CLI) through `GWLP_HWNDPARENT`. It stays on Claude's DWM frame bottom-right, re-checked every 33 ms while Claude or the panel is in front.
  - **Clicks:** they pass through to Claude except over the orb and the open panel. The page reports `{visible, open, orb, panel}` through `overlay_hit`.
  - **Gotcha:** `set_ignore_cursor_events` makes the window layered, and Windows draws a layered window only after `SetLayeredWindowAttributes(255, LWA_ALPHA)`. Without that call the panel is invisible.
  - **Runtime:** `overlay_ready` evaluates `engine/runtime/livery-runtime.js` into the page, because CSP allows only bundled scripts. The runtime runs with `__LIVERY_PANEL_ONLY__`, which mounts only the panel, and the glass is .97 opaque because backdrop blur can't reach another window.
  - **Engine link:** the page uses the extension API (`/api/ext/*`, key from `/api/extension/key` with the bearer token). CSP font-src now includes blob:, and capability `panel.json` covers the window. Page errors go to shell.log as "claude panel: …".
- **Sharp wallpaper in Claude Code:** Prism's KA2 keyframe codec (`engine/ka2`, MIT, copied unchanged) codes the wallpaper at 1280×760 inside an SVG under 131,072 characters. The plugin draws it with `<Shader module="./live-key.ts">`, Prism's decoder plus a `dim` value; fps must be 30 or 60.
  - **Encoding:** `claude.mjs pictureKey` encodes once per wallpaper at low priority in 45–65 s, caches it in `%APPDATA%\Livery\claude-pics` (24 kept), then resyncs. The colour grid shows until the picture is ready, and also when blur ≥ 6 px or Claude offers no shader.
  - **Redraw:** the plugin draws again 4 s after a new picture, because Desktop's first draw can come before its shader.
- **Known limits:**
  - The picture is still.
  - After an unclean Claude quit, Desktop may refuse shaders for up to 5 minutes, and then shows the coded SVG's flat colour (Prism KNOWN-ISSUES).
  - A shader wallpaper keeps some GPU busy while the Code tab is visible.

## v2.4.8 — 2026-11-29: Claude fixes after owner report ("orb disappeared, nothing works")

- **Cause 1:** on the owner's PC, Windows **Animation effects is off** (SPI_GETCLIENTAREAANIMATION false). With it off, Claude Desktop runs no backdrop shaders, so the KA2 picture showed as a flat colour. `claude.mjs animationsOn()` (PowerShell SPI check, cached 30 s) now sends `key` only when animations are on; otherwise Claude gets the colour grid. The engine re-syncs Claude every 30 s so that toggling the setting takes effect. The grid SVG is memoised and its minimum blur is 0.6 cell.
- **Cause 2 (orb):** the tracker trusted its own `shown` flag. It now reads `IsWindowVisible`, re-applies the layer opacity after each show, runs under `catch_unwind`, and logs "claude panel shown/hidden: reason" in shell.log. The page re-sends its hit state every 2 s.
- **Verified on the owner's screen:** Code tab wallpaper drawn (`isDrawn: true`, `sharp: false`), orb in the corner, and the panel opens with the Wallpaper Engine list.
