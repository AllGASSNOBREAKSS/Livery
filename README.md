# Livery

**Windows v2 local build.** A public v2 release has not been published yet; use the locally generated installer described below.

Livery adds glass themes, fonts, wallpapers and a corner panel to supported AI dashboards. Its Windows app lives in the tray. Host application files, signed binaries and `app.asar` are never modified.

![Livery Studio design](docs/screens/01-studio.png)

## Install and open

Run `Livery_2.0.0_x64-setup.exe`. No administrator account or separate Node installation is required. Search **Livery** in Start to reopen it; closing the window keeps it in the tray. Use **Quit completely** to remove the runtime styling and stop the engine. Unsigned Windows installers may show SmartScreen: inspect the source and publisher, then use **More info → Run anyway** if you trust this local build.

## Dashboards

- DeepSeek Harness, Kimi web, Ollama, Antigravity, OpenCode, Hermes and Grok use runtime CDP or WebView2 connections.
- An already running app without a debugging connection needs an explicit **Relaunch with Livery** click. Save drafts first. Livery does not relaunch apps automatically.
- **Claude Desktop opens your installed dashboard without debugging flags. It cannot be themed through the current runtime-only approach.** The separate **Open web Glass window** action is optional and uses its own browser profile; sign in manually.
- The installed production Cursor build also rejects debugging switches. Livery opens Cursor normally and shows native theming as unavailable.
- ChatGPT/Codex compatibility and any remaining live verification gaps are recorded in `HANDOFF.md`. A connected runtime alone is not proof that the renderer works.

## Controls

The bottom-right Grain mark opens the quick panel. Select any of the 40 themes, pick a background, adjust tweaks, or pause individual apps. `Esc` closes the panel; `Ctrl+Alt+Space` toggles it in the focused supported dashboard. Settings → **Full genie animation** explicitly enables the funnel animation even when Windows requests reduced motion.

Uploads require at least 2560×1440, a landscape ratio of 1.5–3.6, and a size no larger than 512 MB. Wallpaper Engine is scanned locally; removed subscriptions and an empty workshop are shown explicitly. Web and executable wallpapers are skipped.

## Browser companion

Load the bundled `companion` folder as an unpacked extension using your browser's extension manager. Open Livery Settings → **Show Companion pairing code**, then paste that code into the extension popup. Treat the code as private. The companion and desktop use the same runtime; no account or cloud service is involved.

## Build and verify

```powershell
npm ci
npm --prefix ui ci
npm --prefix runtime ci
npm run prepare:resources
npm run build:engine
npm --prefix ui run build
npm run test:all
cargo test --locked --manifest-path app/src-tauri/Cargo.toml
npm run release:local
```

`release:local` reads the local updater key from `~/.livery-keys/livery-updater.key` if the signing environment variable is absent. It never prints or uploads that key. Release CI creates a **draft** release. Public release approval and the `TAURI_SIGNING_PRIVATE_KEY` GitHub secret remain owner actions. The updater is configured for signed GitHub manifests; an end-to-end published update must be verified before calling release acceptance complete.

To add the key yourself: open the repository's **Settings → Secrets and variables → Actions → New repository secret**, name it `TAURI_SIGNING_PRIVATE_KEY`, and paste the local key file's contents. `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` is empty for the existing local key. Never put either value in source control or a chat.

## Privacy and removal

Configuration, logs and wallpapers stay in `%APPDATA%\Livery`. Normal theming uses localhost and the host's own debugging protocol. Update checks contact GitHub; opening online dashboards uses their normal services. No chats, screenshots or wallpaper files are uploaded by Livery.

Remove Livery through Windows **Settings → Apps → Installed apps**. The uninstaller restores backed-up shortcuts, removes autostart, and asks whether to keep your settings and uploads.

The repository still uses its historical GitHub URL. If the owner renames it, GitHub redirects that address. Livery is GPL-3.0; bundled font and icon licenses remain with their upstream packages.
