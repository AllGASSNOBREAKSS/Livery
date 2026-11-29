# Livery

**Your AI apps, your look.** Livery puts your wallpapers and a glass theme behind ChatGPT, Codex, Antigravity, DeepSeek, OpenCode, Cursor and Grok on Windows, with a corner panel inside each app to change it in one click.

Livery only changes how the apps *look*. It never changes their fonts, never touches what you type or what the agent answers, and never modifies the apps' files.

![Antigravity with Livery](docs/readme/app-antigravity-anime-dark.jpg)

## How it works

1. Install Livery and accept the Terms. It lives in the tray and starts with Windows.
2. Open your AI apps the way you always do. Livery notices each supported app as it opens and themes it within a few seconds. No restarts, no extra clicks.
3. Pick a theme and a wallpaper once. Livery remembers them, even a year later.

| ChatGPT / Codex | DeepSeek | OpenCode |
|---|---|---|
| ![ChatGPT](docs/readme/app-chatgpt-smoke-dark.jpg) | ![DeepSeek](docs/readme/app-deepseek-anime-dark.jpg) | ![OpenCode](docs/readme/app-opencode-smoke-dark.jpg) |

## The corner panel

A small orb sits in the bottom-right corner of every themed app and steps aside when a button is under it. Click it and the panel opens with a macOS-style genie animation, glass all the way through.

| Opening | Themes | Wallpapers |
|---|---|---|
| ![Genie](docs/readme/genie.gif) | ![Theme tab](docs/readme/panel-theme.png) | ![Wallpaper tab](docs/readme/panel-wallpaper.png) |

- **Theme:** ten themes, one click.
- **Wallpaper:** every Wallpaper Engine wallpaper, your own images and the built-ins. Switching fades in at once, using a thumbnail first and the full-quality file a moment later.
- **Opacity, Blur, Dim:** live sliders.

## Livery Studio

| Welcome | Home | Themes |
|---|---|---|
| ![Welcome](docs/readme/studio-01-welcome.jpg) | ![Home](docs/readme/studio-10-home.jpg) | ![Themes](docs/readme/studio-11-themes.jpg) |
| **Wallpapers** | **Apps** | **Settings** |
| ![Wallpapers](docs/readme/studio-12-wallpapers.jpg) | ![Apps](docs/readme/studio-13-apps.jpg) | ![Settings](docs/readme/studio-14-settings.jpg) |

Studio and every corner panel stay in sync in real time.

## Themes

Graphite Haze, Liquid Mercury, Phosphor CRT, Midnight Blueprint, Pastel Skies, Neon Overdrive, Kapow Comic, Lo-fi Dusk, Aurora Borealis and Sakura Moonrise. Each theme has its own 4K artwork. Glass themes blur the sidebar and the prompt bar; static themes use solid colours. Text colours adjust automatically so they stay readable over any wallpaper.

## Wallpaper Engine

Click **Connect Wallpaper Engine** once. Livery finds your Steam libraries, lists every wallpaper and remembers the connection. Wallpapers you subscribe to later show up on their own.

- **Videos** play live, re-encoded once to your screen size at 30 fps, and pause when the app is minimized.
- **Animated previews** of scenes and web wallpapers play as loops. Other scenes show their artwork.
- **Wallpapers with a different shape** (square or portrait) are shown whole over a soft blurred copy, never stretched or zoomed.
- **Uploads:** images and videos at least 1920×1080, landscape, any file size.

## Supported apps

| App | How |
|---|---|
| ChatGPT and Codex, Antigravity, DeepSeek, OpenCode, Grok | Themed automatically when they open |
| Cursor | Only when its build allows Livery's connection |
| Claude Desktop | Code tab follows your Livery theme colours, frosted panels and wallpaper through Claude's official theme API (Livery installs a small Claude Code plugin; restart Claude once). Built on [Prism Themes](https://github.com/f1ymango/prism-themes) (MIT). |

## Privacy and security

- **Livery never reads, stores or sends** your chats, prompts, API keys, passwords, accounts or subscription details. It only sets colours and backgrounds.
- **The local server** listens on 127.0.0.1 only. Every request needs a per-launch token, and browser origins are checked. Wallpaper and font requests from apps accept plain ids only, never file paths.
- **The in-app panel** can only change the look: theme, wallpaper, opacity, blur and dim. It cannot change settings, other apps or anything outside Livery.
- **App connections:** apps are opened with Chromium's local debugging port on 127.0.0.1, which only programs already running on your PC can reach. Livery never touches app files, signed binaries or `app.asar`.
- **Updates** are signed and checked against Livery's public key before they install.
- **Usage stats:** at most one anonymous ping a day (a random install id and the app version), sent only after you accept the Terms and only if a stats address is configured. You can turn it off in Settings → Privacy. Download counts come from GitHub releases: `node scripts/download-stats.mjs`.

## Performance

Idle: under 1% CPU and about 80 MB of memory in total. Theming work runs in short slices and pauses while you scroll or type, so the apps and their agents keep full speed. The wallpaper is one GPU layer and pauses when the app is hidden.

## Build from source

```powershell
npm ci; npm ci --prefix ui; npm ci --prefix runtime
npm run test:all
npm run release:local   # signed NSIS installer in app/src-tauri/target/release/bundle/nsis
```

Livery's own fonts: drop `ShadowOfTheDeads.otf` and `Coolvetica Rg.otf` into `ui/public/fonts/` before building.

Tools: `scripts/audit.mjs` (opacity, contrast, seams and composer checks on live apps), `scripts/panel-shots.mjs` (panel and genie captures), `scripts/switch-latency.mjs`, `scripts/recon.mjs`.

## License

GPL-3.0.
