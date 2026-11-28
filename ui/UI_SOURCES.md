# app-ui: where every UI piece came from

The registries (ui.shadcn.com, magicui.design, fancycomponents.dev) were blocked from the build machine,
so components were installed with each library's documented *manual* method (copy source + npm deps).
On a normal PC you can refresh any of them with the CLI, since components.json already lists the registries:

    npx shadcn@latest add button switch slider tabs ...        # shadcn/ui (new-york-v4)
    npx shadcn@latest add @magicui/dither @magicui/file-tree    # Magic UI
    npx shadcn@latest add @fancy/scramble-hover ...             # Fancy Components

| Library | Version / source | Where |
|---|---|---|
| shadcn/ui | github.com/shadcn-ui/ui `apps/v4/registry/new-york-v4/ui/*` (all 62) | src/components/ui |
| Magic UI Dither + File Tree | github.com/magicuidesign/magicui `apps/www/registry/magicui/` | src/components/ui/dither.tsx, file-tree.tsx |
| Fancy Components (all 40+) | github.com/danielpetho/fancy `src/fancy/components/**` + hooks + utils | src/components/fancy, src/hooks, src/utils |
| Ariakit | npm `@ariakit/react` | Hovercard (Apps), Popover (Corner panel) |
| loading.dev | npm `loading-dev` | Radar, Orbit, Ring spinners |

Run: `npm install && npm run dev`  ·  Build: `npm run build`

## v4 additions
| Piece | Source |
|---|---|
| App logos (Claude, ChatGPT/OpenAI, Codex, Kimi, DeepSeek, Ollama, Antigravity, OpenCode, Gemini, Grok, Cursor) | npm `@lobehub/icons-static-svg` (MIT) → src/logos.tsx |
| Genie open/close | src/components/genie.tsx: html-to-image snapshot + WebGL 56-row mesh warp (sides curve in, then slide into the orb) |
| Corner panel | src/components/corner-panel.tsx: Themes / Backgrounds / Tweaks / Apps tabs, product name in footer |
| 40 themes, 13 fonts | src/themes.ts (+ @fontsource packages) |
| Tweaks (layout, type, colour, effects, clean-up) | src/store.tsx `Tweaks`, src/views/tweaks.tsx, applied in src/views/preview.tsx |
| Wallpaper Engine auto-import UI | src/views/wallpapers.tsx (pipeline steps mirror src/wallpaper/discovery.mjs in the main repo) |
| Fancy: Circling Elements, Box Carousel, Pixel Trail, Vertical Cut Reveal, Scramble Hover, Typewriter, Number Ticker, Text Rotate, Letter Swap | src/components/fancy |
