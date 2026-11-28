# Livery v2 engineering handoff

Read this before changing the app. Earlier v1 history and Claude's initial v2 handoff are preserved in `docs/HANDOFF-v1-history.md`; old v1 run commands there are obsolete.

## Safety and identity

- Author commits as `ALLGASSNOBREAKSS <137570698+AllGASSNOBREAKSS@users.noreply.github.com>` on `version-2`.
- Never modify host app files, `app.asar`, signed EXEs or WindowsApps. Use runtime CDP/WebView2 or the Companion.
- Native Claude rejects debugging flags. The owner explicitly chose **open installed Claude by default**. Web Glass is a separate opt-in action. Never claim native Claude is themed.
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
- A first stress attempt exposed the rapid close-click issue and test harness URL matching problems; those were corrected. **Final stress and installed lifecycle/performance checks are still in progress. Do not call them passed until the final report is checked.**
- ChatGPT/Codex: an older CDP instance had no visible native window and produced black captures. The visible Codex window is PID 26512 and was started without that debug connection. It hosts this chat; do not kill it. Runtime attachment to the old background instance is not visual proof for the current dashboard.
- Wallpaper Engine on this PC has no usable downloaded items and stale config references. Empty/stale states are exercised; a new Workshop subscription was not authorized.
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

1. Finish installed five-minute stress checks with real visible windows; correct any failures and record the final result.
2. Verify clean Quit removes injected styles but leaves host processes alive; relaunch from Start; check engine recovery in the installed shell. Save the perf report.
3. Rebundle the final runtime correction, update the local installation and deliver installer/report links. Keep acceptance gaps explicit.
4. Only after every applicable acceptance gate passes: draft PR, owner-provided GitHub signing secret and public release approval. Do not merge or publish prematurely.
