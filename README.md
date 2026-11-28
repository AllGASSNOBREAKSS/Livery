<p align="center">
  <img src="assets/prismdeck-logo.svg" alt="PrismDeck" width="440" />
</p>

<h1 align="center">PrismDeck</h1>

<p align="center">
  <strong>Zero-ASAR</strong> futuristic frosted-glass UI, custom image &amp; video wallpaper engine, blurred Windows <strong>Desktop Acrylic</strong> mode, dedicated <strong>Search &amp; Prompt Bar Transparency Studio</strong>, and live multi-platform enhancer for <strong>Antigravity, Claude, Codex, ChatGPT, Kimi, Ollama, OpenCode, DeepSeek, Hermes &amp; Web AI Dashboards</strong>.
</p>

<p align="center">
  <img alt="Zero-ASAR" src="https://img.shields.io/badge/Zero--ASAR-100%25%20Safe-34A853?style=flat-square" />
  <img alt="Zero Dependencies" src="https://img.shields.io/badge/Dependencies-0%20npm%20packages-38BDF8?style=flat-square" />
  <img alt="Node.js 22+" src="https://img.shields.io/badge/Node.js-%3E%3D22%20LTS-A855F7?style=flat-square" />
  <img alt="18 Presets" src="https://img.shields.io/badge/Presets-18%20Themes-F472B6?style=flat-square" />
  <img alt="Platforms" src="https://img.shields.io/badge/Platforms-13%20AI%20Apps%20%26%20Web-38BDF8?style=flat-square" />
  <a href="LICENSE"><img alt="GPL-3.0 License" src="https://img.shields.io/badge/License-GPL--3.0-34A853?style=flat-square" /></a>
</p>

---

> **Developer & AI Agent Handoff:** Read [HANDOFF.md](HANDOFF.md) before modifying code in this repository, and update `HANDOFF.md` (*Session Log*, *Current Verified State*, *Next Priorities*) on **every session** working in this repo.

## Supported AI Platforms

PrismDeck enhances **desktop AI apps** (via Chromium DevTools Protocol / WebView2 debug ports without modifying binaries or `app.asar`), **Chromium Glass Windows** (`--app` + CDP for web-first or fuse-locked platforms), and **web AI dashboards** (via the bundled **PrismDeck Companion** MV3 browser extension):

| Platform | Desktop Support | Web Dashboard Support | Search &amp; Prompt Bar Enhancement |
| --- | --- | --- | --- |
| **Antigravity &amp; Antigravity IDE** | `electron-cdp` (`DevToolsActivePort` + Swarm iframe) | — | `.surface-composer-card`, `[data-testid="agent-input-box"]` |
| **Claude** | Glass Window (`claude.ai`) + preserves native `Claude.exe` | `claude.ai` | `.ProseMirror`, `fieldset`, `[data-testid="chat-input-ssr"]` |
| **OpenAI ChatGPT &amp; Codex** | `electron-cdp` (`ChatGPT.exe` / `Codex.exe` on `:9333`) | `chatgpt.com`, `chat.openai.com` | `[class*="ComposerLayoutBody"]`, `#prompt-textarea`, `[data-testid="composer-background"]` |
| **Kimi** | Glass Window (`kimi.com`) + `Kimi.exe` | `kimi.com`, `kimi.moonshot.cn` | `.chat-input`, `[class*="input-box"]`, `[class*="search-bar"]` |
| **Ollama &amp; Open WebUI** | `webview2-cdp` (`ollama app.exe` via `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS`) | `localhost:3000`, `localhost:8080` | `#chat-textarea`, `#chat-input-container`, `input[type="search"]` |
| **OpenCode** | `electron-cdp` (`OpenCode.exe`) | `localhost:4096` | `[data-component="prompt"]`, `[data-slot="prompt"]` |
| **DeepSeek** | `electron-cdp` (`DeepSeek Harness.exe`) | `chat.deepseek.com` | `#chat-input`, `[class*="ds-chat-input"]` |
| **Hermes / Cursor / Gemini / Grok** | `electron-cdp` | `gemini.google.com`, `aistudio.google.com`, `grok.com` | Universal glass composer &amp; search-box rules |

---

## Key Features

- **Zero-ASAR & Non-Destructive:** Never alters `app.asar`, signed WindowsApps binaries, or internal host databases. Everything runs via standard CDP (`--remote-debugging-port=0` / WebView2 debug port) or the user-installed MV3 browser extension.
- **Search &amp; Prompt Bar Transparency Studio:** Independent controls for search/composer **Opacity (5%–95%)**, **Backdrop Blur (0–36px)**, **Corner Radius**, **Glow Intensity**, and 4 border styles (**Prismatic**, **Specular**, **Neon**, **Minimal**).
- **18 Designer Presets (14 Dark + 4 Light):** Includes futuristic **Aether Quantum**, **Solaris Neon**, **Midnight Glass**, **Tokyo Night**, **Sakura**, **Crimson**, **Catppuccin Mocha**, **Dracula**, **Rosé Pine**, **Gruvbox**, **Cyberpunk**, **Emerald**, **Amethyst**, plus 4 daylight presets.
- **Custom Image &amp; Video Wallpapers + Desktop Acrylic:**
  - Drag-and-drop local image/video uploads up to **512 MiB** (`.png`, `.jpg`, `.jpeg`, `.webp`, `.gif`, `.avif`, `.bmp`, `.mp4`, `.webm`, `.mov`, `.m4v`, `.mkv`) with backpressure disk streaming and HTTP `206 Range` playback.
  - **Windows Desktop Wallpaper (Acrylic):** Mirrors and blurs your active Windows desktop wallpaper automatically.
  - **Ambient Aurora Mesh:** Animated holographic aurora gradient backdrop when no custom media is chosen (or layered subtly underneath).
  - **Steam Wallpaper Engine Discovery:** Auto-scans Steam libraries (`libraryfolders.vdf`), Registry, and drives `C:`–`Z:`.
- **Native Windows Desktop App (`dist/PrismDeck.exe`):** Zero-dependency compiled C# WebView2 host (`csc.exe`) with DWM dark/light titlebar sync and single-instance activation.
- **Startup &amp; Clean Shutdown Lifecycle:**
  - Toggle **Launch automatically on Windows Startup** (silent `wscript.exe` launcher + reversible `.lnk` shortcut backup/restore).
  - Toggle **Close background daemon on exit** so closing PrismDeck cleanly shuts down the background service when desired.
- **In-App Quick Panel (`Ctrl+Shift+Alt+P`):** Floating translucent controls inside every injected desktop app without leaving your chat.

---

## Quick Start

### 1. Run One-Click Installer (Windows)
```powershell
powershell -ExecutionPolicy Bypass -File .\install.ps1
```
Or double-click `install.cmd`.

### 2. Launch Studio &amp; Daemon Manually
```bash
npm run app        # Builds dist/PrismDeck.exe, starts daemon (:19430), opens Studio
npm run platforms  # Lists detected AI apps & live CDP status
npm test           # Runs automated test suite
```

### 3. Install Browser Extension (for ChatGPT Web, Claude Web, Kimi, DeepSeek, Open WebUI)
1. Open `chrome://extensions` (or `edge://extensions` / `opera://extensions`).
2. Enable **Developer mode**.
3. Click **Load unpacked** and select the `extension/` folder inside this repository.
4. Keep PrismDeck running — open tabs sync automatically!

### 4. Clean Uninstall
Double-click `uninstall.cmd` or run:
```powershell
powershell -ExecutionPolicy Bypass -File .\uninstall.ps1
```

---

## Credits &amp; License

Inspired by [HaydernCenterpoint/Antigravity-Enhanced](https://github.com/HaydernCenterpoint/Antigravity-Enhanced) and expanded into a unified multi-platform glass &amp; wallpaper engine across desktop and web AI workspaces.
Released under the [GNU General Public License v3.0](LICENSE).
