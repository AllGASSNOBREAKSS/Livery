# Changelog

## v2.1.0
- **Takeover by default.** Livery now re-declares each app's own design tokens (surface, text, border, accent) with theme values, then sweeps for leftover opaque containers and clears them. Fixes the black and white patches, the half-dark/half-light split and the lines across sections.
- **Two regions.** The left navigation column is one continuous panel (blurred glass or a static tint); the chat area shows the wallpaper; the prompt bar and every search box are one glass box with no inner layers.
- **Readable text everywhere.** The engine sends a 32×18 luminance grid of the wallpaper; each region gets the text colour that reaches at least 4.5:1, raising the dim or tint when needed. Text whose own colour still fails is recoloured.
- **Seven themes:** Smoke, Liquid Chrome, Terminal Green, Blueprint, Anime Glass, Neon Arcade, Comic Pop. Themes never change fonts.
- **Supported apps:** Antigravity, Claude, ChatGPT and Codex, OpenCode, DeepSeek, Cursor, Grok. Kimi, Ollama, Hermes, Gemini and Antigravity IDE were removed.
- **Corner panel** rebuilt: Theme | Wallpaper tabs, backdrop switch, wallpaper dropdown with a Playing badge, Opacity / Blur / Dim sliders. Opens with a 220 ms spring and closes in 160 ms; the snapshot genie and html-to-image are gone.
- **Wallpapers:** switching cross-fades over 250 ms and sends only the wallpaper part. Wallpaper Engine videos play from Steam (cached re-encode at window size, 30 fps); web and application wallpapers show their preview as a still image. No size limits; uploads need 1920×1080 or larger, landscape.
- **Studio:** only Home, Themes, Wallpapers, Apps and Settings. No command bar, tweaks, fonts, brand lab, file tree or low-res filter. Every page has an error boundary.
- **Crash safety:** a Rust panic hook writes logs/shell-panic.log; runtime errors are reported to the engine log; apps that replace adoptedStyleSheets keep their theme.
- **scripts/audit.mjs** checks opacity, contrast, seams and the composer on every attached app.

## v2.0.0 — Initial PrismDeck Release
- Multi-platform CDP discovery and live injector across Antigravity, Antigravity IDE, Claude Desktop, Codex, ChatGPT Desktop, Ollama Desktop (WebView2), OpenCode, DeepSeek Harness, Hermes, and Cursor.
- Dedicated Search & Prompt Bar Transparency Engine (opacity, blur, corner radius, glow intensity, and Prismatic/Specular/Neon/Minimal border styles).
- 18 WCAG-AA designer presets (14 Dark + 4 Light) including Aether Quantum and Solaris Neon.
- 512 MiB local image/video upload vault, Windows Desktop Acrylic mode, Ambient Aurora Mesh, and Steam Wallpaper Engine auto-discovery.
- Bundled MV3 PrismDeck Companion browser extension for ChatGPT, Claude, Kimi, DeepSeek, Open WebUI, OpenCode Web, Gemini, and Grok.
- Zero-dependency C# WebView2 native Windows Desktop App (`dist/PrismDeck.exe`) with Windows Startup & clean daemon shutdown options.
