// Deterministic SVG wallpaper art (stand-ins for Wallpaper Engine previews in the prototype).
function rng(seed: number) {
  let s = seed >>> 0
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32)
}

export function wallArt(seed: number, palette: string[], style: "blobs" | "rays" | "rings" | "dunes" = "blobs") {
  const r = rng(seed)
  const W = 1600, H = 900
  const [bg, ...cols] = palette
  let body = ""
  if (style === "blobs") {
    for (let i = 0; i < 7; i++) {
      const c = cols[i % cols.length]
      body += `<circle cx="${(r() * W) | 0}" cy="${(r() * H) | 0}" r="${(180 + r() * 380) | 0}" fill="${c}" opacity="${(0.35 + r() * 0.5).toFixed(2)}"/>`
    }
    body = `<g filter="url(#b)">${body}</g>`
  } else if (style === "rays") {
    const cx = W * (0.3 + r() * 0.4)
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * Math.PI * 2, c = cols[i % cols.length]
      body += `<path d="M${cx} ${H} L${cx + Math.cos(a) * 2200} ${H + Math.sin(a) * 2200} L${cx + Math.cos(a + 0.12) * 2200} ${H + Math.sin(a + 0.12) * 2200}Z" fill="${c}" opacity=".55"/>`
    }
    body = `<g filter="url(#s)">${body}</g><circle cx="${cx}" cy="${H}" r="220" fill="${cols[0]}" filter="url(#b)"/>`
  } else if (style === "rings") {
    const cx = W * (0.35 + r() * 0.3), cy = H * (0.35 + r() * 0.3)
    for (let i = 14; i > 0; i--) body += `<circle cx="${cx}" cy="${cy}" r="${i * 70}" fill="none" stroke="${cols[i % cols.length]}" stroke-width="${18 + r() * 20}" opacity=".7"/>`
    body = `<g filter="url(#s)">${body}</g>`
  } else {
    for (let i = 0; i < 9; i++) {
      const y = 260 + i * 80, c = cols[i % cols.length]
      body += `<path d="M0 ${y} C ${400 + r() * 200} ${y - 160 - r() * 80}, ${900 + r() * 200} ${y + 120}, ${W} ${y - 60 - r() * 60} L ${W} ${H} L 0 ${H} Z" fill="${c}" opacity="${(0.45 + i * 0.05).toFixed(2)}"/>`
    }
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice"><defs><filter id="b" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="90"/></filter><filter id="s"><feGaussianBlur stdDeviation="6"/></filter></defs><rect width="100%" height="100%" fill="${bg}"/>${body}</svg>`
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`
}

export type WEItem = {
  id: string
  title: string
  type: "video" | "scene" | "web" | "application"
  res: string
  size: string
  lib: string
  src: string
  ok: boolean
  why?: string
  tags: string[]
}

const P = {
  night: ["#05060d", "#3b2bff", "#ff2a6d", "#00e6ff"],
  sunset: ["#1a0612", "#ff6b3d", "#ffd36e", "#b0185b"],
  forest: ["#04140b", "#1f7a4d", "#9ae66e", "#0b3d2e"],
  ice: ["#0d1520", "#8fd3ff", "#ffffff", "#5e81ac"],
  gold: ["#0b0903", "#F5D30A", "#7a5a00", "#3a3a3a"],
  rose: ["#1c0c14", "#ffb7d5", "#b967ff", "#ff71ce"],
  mono: ["#050505", "#e5e5e5", "#555555", "#9a9a9a"],
  ocean: ["#00101c", "#18c8ff", "#0060a8", "#7dffe0"],
}

export const WE_ITEMS: WEItem[] = [
  { id: "2893461017", title: "Rain on Glass 4K", type: "video", res: "3840×2160", size: "212 MB", lib: "D:\\SteamLibrary", src: wallArt(11, P.ice, "blobs"), ok: true, tags: ["4K", "calm"] },
  { id: "1185467205", title: "Neon Tokyo Drive", type: "video", res: "2560×1440", size: "96 MB", lib: "D:\\SteamLibrary", src: wallArt(7, P.night, "rays"), ok: true, tags: ["city", "neon"] },
  { id: "2147012345", title: "Golden Hour Dunes", type: "scene", res: "3840×2160", size: "18 MB", lib: "C:\\Program Files (x86)\\Steam", src: wallArt(3, P.sunset, "dunes"), ok: true, tags: ["4K", "warm"] },
  { id: "3301188420", title: "Monolith Rings", type: "scene", res: "5120×2880", size: "34 MB", lib: "E:\\Games\\Steam", src: wallArt(21, P.gold, "rings"), ok: true, tags: ["5K", "minimal"] },
  { id: "2764090012", title: "Deep Ocean Particles", type: "video", res: "7680×4320", size: "488 MB", lib: "E:\\Games\\Steam", src: wallArt(5, P.ocean, "blobs"), ok: true, tags: ["8K"] },
  { id: "2501337009", title: "Emerald Forest Mist", type: "video", res: "3840×2160", size: "160 MB", lib: "D:\\SteamLibrary", src: wallArt(9, P.forest, "dunes"), ok: true, tags: ["4K", "nature"] },
  { id: "2981112233", title: "Pink Nebula", type: "scene", res: "3840×2160", size: "22 MB", lib: "D:\\SteamLibrary", src: wallArt(13, P.rose, "blobs"), ok: true, tags: ["space"] },
  { id: "1999000111", title: "Mono Vinyl", type: "scene", res: "2560×1440", size: "9 MB", lib: "C:\\Program Files (x86)\\Steam", src: wallArt(17, P.mono, "rings"), ok: true, tags: ["minimal"] },
  { id: "3011122233", title: "Interactive Clock", type: "web", res: "HTML", size: "2 MB", lib: "D:\\SteamLibrary", src: wallArt(19, P.night, "rings"), ok: false, why: "Web wallpapers run scripts. They stay sandboxed in Wallpaper Engine and aren't imported into AI apps.", tags: ["web"] },
  { id: "998877665", title: "Old Pixel Art", type: "video", res: "1280×720", size: "14 MB", lib: "C:\\Program Files (x86)\\Steam", src: wallArt(23, P.sunset, "rays"), ok: false, why: "Below 2560×1440, so it would look blurry stretched across a dashboard.", tags: ["720p"] },
  { id: "2222333444", title: "Audio Visualizer.exe", type: "application", res: "App", size: "41 MB", lib: "E:\\Games\\Steam", src: wallArt(29, P.night, "blobs"), ok: false, why: "Application wallpapers are programs, not images. They can't be shown inside other apps.", tags: ["app"] },
]

export const BUILTIN = [
  { id: "b-gold", name: "Gold Dust", src: wallArt(101, P.gold, "blobs") },
  { id: "b-ice", name: "Ice Field", src: wallArt(102, P.ice, "blobs") },
  { id: "b-rose", name: "Rose Dunes", src: wallArt(103, P.rose, "dunes") },
  { id: "b-night", name: "Night Rays", src: wallArt(104, P.night, "rays") },
  { id: "b-forest", name: "Canopy", src: wallArt(105, P.forest, "blobs") },
  { id: "b-mono", name: "Mono Rings", src: wallArt(106, P.mono, "rings") },
]
