// Deterministic SVG art, used as a local stand-in for built-in background thumbnails.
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

export const BUILTIN = [
  { id: "b-gold", name: "Gold Dust", src: wallArt(101, P.gold, "blobs") },
  { id: "b-ice", name: "Ice Field", src: wallArt(102, P.ice, "blobs") },
  { id: "b-rose", name: "Rose Dunes", src: wallArt(103, P.rose, "dunes") },
  { id: "b-night", name: "Night Rays", src: wallArt(104, P.night, "rays") },
  { id: "b-forest", name: "Canopy", src: wallArt(105, P.forest, "blobs") },
  { id: "b-mono", name: "Mono Rings", src: wallArt(106, P.mono, "rings") },
]
