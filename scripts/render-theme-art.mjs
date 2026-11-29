// Renders every theme's background art as a procedural scene in headless Edge,
// then encodes 3840x2160 JPEGs (q90) and 640x360 thumbnails with the bundled ffmpeg.
//
//   node scripts/render-theme-art.mjs            render all themes, print average luma
//   node scripts/render-theme-art.mjs neon aurora   render only these
//   node scripts/render-theme-art.mjs --write    also patch wallLuma in shared/themes.ts
//
// Scenes are pure SVG built from a seeded PRNG, so a re-run gives the same pictures.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const FFMPEG = join(ROOT, 'app/src-tauri/resources/engine/bin/ffmpeg.exe');
const OUT = join(ROOT, 'app/src-tauri/resources/engine/art');
const THEMES_FILE = join(ROOT, 'shared/themes.ts');
const W = 1920, H = 1080;

// ---------- helpers ----------
function prng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const f = (n) => Math.round(n * 10) / 10;
const times = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join('');
const stops = (...s) => s.map(([o, c, a = 1]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`).join('');
const grain = (op = 0.07, freq = 0.85) => ({
  defs: `<filter id="grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="${freq}" numOctaves="2" seed="7" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/></filter>`,
  body: `<rect width="${W}" height="${H}" filter="url(#grain)" opacity="${op}" style="mix-blend-mode:overlay"/>`,
});
const vignette = (op = 0.6, inner = 0.55) => ({
  defs: `<radialGradient id="vig" cx="50%" cy="50%" r="75%">${stops([inner, '#000', 0], [1, '#000', op])}</radialGradient>`,
  body: `<rect width="${W}" height="${H}" fill="url(#vig)"/>`,
});
const stars = (r, n, yMax, maxR = 1.6, color = '#fff') =>
  times(n, () => {
    const y = r() ** 1.6 * yMax;
    const s = 0.4 + r() ** 3 * maxR;
    return `<circle cx="${f(r() * W)}" cy="${f(y)}" r="${f(s)}" fill="${color}" opacity="${f(0.25 + r() * 0.75)}"/>`;
  });
const doc = (defs, body) => `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;padding:0;background:#000;overflow:hidden}svg{display:block}</style></head><body>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs>${defs}</defs>${body}</svg></body></html>`;

// ---------- scenes ----------
const scenes = {
  // Graphite Haze: volumetric smoke curling through a single shaft of light.
  smoke() {
    const r = prng(11), g = grain(0.08), v = vignette(0.7, 0.35);
    const plume = (id, seed, freq, oct, k, b, disp) => `<filter id="${id}" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="${freq}" numOctaves="${oct}" seed="${seed}" result="n"/>
      <feColorMatrix in="n" type="matrix" values="0 0 0 0 .86  0 0 0 0 .86  0 0 0 0 .88  ${k} 0 0 0 ${b}" result="a"/>
      <feTurbulence type="turbulence" baseFrequency="0.004" numOctaves="2" seed="${seed + 3}" result="w"/>
      <feDisplacementMap in="a" in2="w" scale="${disp}" xChannelSelector="R" yChannelSelector="G"/></filter>`;
    const defs = `
      <radialGradient id="bg" cx="58%" cy="0%" r="110%">${stops([0, '#3a3a3d'], [0.45, '#1c1c1e'], [1, '#0a0a0b'])}</radialGradient>
      <linearGradient id="beam" x1="0" y1="0" x2="0" y2="1">${stops([0, '#fff', 0.2], [1, '#fff', 0])}</linearGradient>
      <filter id="soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="40"/></filter>
      <filter id="dust"><feGaussianBlur stdDeviation="1.2"/></filter>
      ${plume('p1', 3, '0.0016 0.0042', 6, 2.4, -1.05, 260)}
      ${plume('p2', 9, '0.0028 0.0065', 5, 2.1, -1.0, 180)}
      ${plume('p3', 21, '0.005 0.009', 4, 1.9, -1.0, 120)}
      <radialGradient id="m1" cx="62%" cy="45%" r="55%">${stops([0, '#fff'], [0.6, '#fff', 0.6], [1, '#fff', 0])}</radialGradient>
      <radialGradient id="m2" cx="30%" cy="70%" r="50%">${stops([0, '#fff', 0.9], [1, '#fff', 0])}</radialGradient>
      <mask id="mk1"><rect width="${W}" height="${H}" fill="url(#m1)"/></mask>
      <mask id="mk2"><rect width="${W}" height="${H}" fill="url(#m2)"/></mask>
      ${g.defs}${v.defs}`;
    const body = `<rect width="${W}" height="${H}" fill="url(#bg)"/>
      <polygon points="1050,-50 1420,-50 1250,1150 560,1150" fill="url(#beam)" filter="url(#soft)" opacity=".8"/>
      <g mask="url(#mk1)" opacity=".55"><rect width="${W}" height="${H}" filter="url(#p1)"/></g>
      <g mask="url(#mk2)" opacity=".4"><rect width="${W}" height="${H}" filter="url(#p2)"/></g>
      <g mask="url(#mk1)" opacity=".3"><rect width="${W}" height="${H}" filter="url(#p3)"/></g>
      <g filter="url(#dust)">${times(160, () => {
        const x = 700 + r() * 800, y = r() * H;
        return `<circle cx="${f(x)}" cy="${f(y)}" r="${f(0.6 + r() * 1.8)}" fill="#fff" opacity="${f(0.1 + r() * 0.45)}"/>`;
      })}</g>
      ${v.body}${g.body}`;
    return doc(defs, body);
  },

  // Liquid Mercury: molten chrome ripples with mirror-bright highlights.
  chrome() {
    const g = grain(0.035), v = vignette(0.3, 0.6), r = prng(5);
    const chromeStops = [
      ['#1d1d23', '#d9d9e0', '#55555e', '#fbfbfd', '#2a2a31', '#a9a9b3', '#ececf1'],
      ['#e9e9ee', '#4b4b54', '#ffffff', '#8a8a94', '#16161b', '#c8c8d0', '#f6f6f9'],
      ['#9a9aa4', '#ffffff', '#3a3a42', '#d4d4dc', '#202026', '#f0f0f4', '#6c6c76'],
    ];
    let gdefs = '', ribbons = '';
    for (let i = 0; i < 9; i++) {
      const set = chromeStops[i % 3], ph = r() * 6, ph2 = r() * 6, ph3 = r() * 6;
      const base = -60 + i * 140 + r() * 40, A = 70 + r() * 90, T = 90 + r() * 90, P = 260 + r() * 220;
      gdefs += `<linearGradient id="rb${i}" x1="0" y1="0" x2="${f(0.15 + r() * 0.3)}" y2="1">${stops(...set.map((c, k) => [f(k / (set.length - 1)), c]))}</linearGradient>`;
      const top = [], bot = [];
      for (let x = -200; x <= W + 200; x += 12) {
        const y = base + A * Math.sin(x / P + ph) + A * 0.35 * Math.sin(x / (P * 0.43) + ph2);
        const t = T * (0.55 + 0.45 * Math.sin(x / (P * 1.7) + ph3));
        top.push(`${x},${f(y)}`); bot.unshift(`${x},${f(y + t)}`);
      }
      const d = `M${top.join(' L')} L${bot.join(' L')}Z`;
      ribbons += `<path d="${d}" fill="#000" opacity=".35" filter="url(#rshadow)" transform="translate(0 26)"/>
        <path d="${d}" fill="url(#rb${i})"/>
        <path d="M${top.join(' L')}" fill="none" stroke="#fff" stroke-width="2.5" stroke-opacity=".75" filter="url(#edge)"/>`;
    }
    const defs = `${gdefs}
      <linearGradient id="bgc" x1="0" y1="0" x2="1" y2="1">${stops([0, '#d6d6dc'], [0.5, '#8e8e98'], [1, '#c4c4cc'])}</linearGradient>
      <filter id="rshadow" x="-5%" y="-50%" width="110%" height="200%"><feGaussianBlur stdDeviation="22"/></filter>
      <filter id="edge"><feGaussianBlur stdDeviation="1.2"/></filter>
      <radialGradient id="ball" cx="38%" cy="32%" r="70%">${stops([0, '#ffffff'], [0.18, '#eeeef3'], [0.45, '#7c7c86'], [0.7, '#24242a'], [0.86, '#9a9aa4'], [1, '#e8e8ee'])}</radialGradient>
      <radialGradient id="cool" cx="85%" cy="5%" r="70%">${stops([0, '#cfe3ff', 0.35], [1, '#cfe3ff', 0])}</radialGradient>
      <radialGradient id="warm" cx="5%" cy="100%" r="60%">${stops([0, '#ffd9c2', 0.25], [1, '#ffd9c2', 0])}</radialGradient>
      <filter id="shadow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="28"/></filter>
      ${g.defs}${v.defs}`;
    const sphere = (cx, cy, rad) => `<circle cx="${cx + rad * 0.2}" cy="${cy + rad * 0.3}" r="${rad}" fill="#000" opacity=".45" filter="url(#shadow)"/>
      <circle cx="${cx}" cy="${cy}" r="${rad}" fill="url(#ball)"/>
      <ellipse cx="${cx - rad * 0.32}" cy="${cy - rad * 0.4}" rx="${rad * 0.22}" ry="${rad * 0.12}" fill="#fff" opacity=".85" transform="rotate(-28 ${cx - rad * 0.32} ${cy - rad * 0.4})"/>`;
    const body = `<rect width="${W}" height="${H}" fill="url(#bgc)"/>
      ${ribbons}
      <rect width="${W}" height="${H}" fill="url(#cool)"/><rect width="${W}" height="${H}" fill="url(#warm)"/>
      ${sphere(1460, 330, 140)}${sphere(1680, 780, 76)}${sphere(360, 860, 54)}
      ${v.body}${g.body}`;
    return doc(defs, body);
  },

  // Phosphor Terminal: a CRT humming with falling glyph columns and a live prompt.
  terminal() {
    const r = prng(42), g = grain(0.09);
    const glyphs = 'ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄ0123456789ABCDEF<>/=*+#$%';
    let cols = '';
    for (let x = 12; x < W; x += 26) {
      if (r() < 0.25) continue;
      const len = 6 + Math.floor(r() * 26), head = Math.floor(r() * 46) - 6, size = 16 + Math.floor(r() * 3) * 2;
      for (let k = 0; k < len; k++) {
        const y = (head - k) * 24;
        if (y < -20 || y > H + 20) continue;
        const ch = glyphs[Math.floor(r() * glyphs.length)];
        const op = k === 0 ? 0.95 : Math.max(0.05, 0.55 * (1 - k / len));
        cols += `<text x="${x}" y="${y}" font-size="${size}" fill="${k === 0 ? '#d8ffe0' : '#33ff66'}" opacity="${f(op * 0.55)}">${ch}</text>`;
      }
    }
    const lines = ['$ livery attach --all', '  scanning sessions ......... ok', '  injecting runtime ......... ok', '  palette: phosphor/p1 ...... ok', '', '$ _'];
    const defs = `
      <radialGradient id="bg" cx="50%" cy="48%" r="72%">${stops([0, '#073a16'], [0.45, '#03200b'], [1, '#000'])}</radialGradient>
      <pattern id="scan" width="4" height="4" patternUnits="userSpaceOnUse"><rect width="4" height="2" fill="#000" opacity=".38"/></pattern>
      <filter id="glow" x="-5%" y="-5%" width="110%" height="110%"><feGaussianBlur stdDeviation="3" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
      <filter id="bloom"><feGaussianBlur stdDeviation="60"/></filter>
      <radialGradient id="crt" cx="50%" cy="50%" r="72%">${stops([0.6, '#000', 0], [0.9, '#000', 0.75], [1, '#000', 0.98])}</radialGradient>
      ${g.defs}`;
    const body = `<rect width="${W}" height="${H}" fill="url(#bg)"/>
      <ellipse cx="960" cy="540" rx="700" ry="380" fill="#1aff55" opacity=".05" filter="url(#bloom)"/>
      <g font-family="Consolas, 'MS Gothic', monospace" filter="url(#glow)">${cols}</g>
      <rect x="640" y="410" width="640" height="250" rx="6" fill="#000" opacity=".72"/>
      <rect x="640" y="410" width="640" height="250" rx="6" fill="none" stroke="#33ff66" stroke-opacity=".55" stroke-width="1.5"/>
      <g font-family="Consolas, monospace" font-size="22" fill="#9dffb4" filter="url(#glow)">${lines.map((l, i) => `<text x="672" y="${458 + i * 34}" xml:space="preserve">${l}</text>`).join('')}
        <rect x="708" y="${458 + 5 * 34 - 19}" width="13" height="23" fill="#33ff66"/></g>
      <rect width="${W}" height="${H}" fill="url(#scan)"/>
      <rect width="${W}" height="${H}" fill="url(#crt)"/>${g.body}`;
    return doc(defs, body);
  },

  // Midnight Blueprint: drafting-table technical drawings on cyanotype blue.
  blueprint() {
    const r = prng(8), g = grain(0.1, 0.7);
    const gear = (cx, cy, R, teeth, depth) => {
      let d = '';
      for (let i = 0; i < teeth * 4; i++) {
        const a = (i / (teeth * 4)) * Math.PI * 2, rad = i % 4 < 2 ? R : R - depth;
        d += `${i ? 'L' : 'M'}${f(cx + Math.cos(a) * rad)},${f(cy + Math.sin(a) * rad)}`;
      }
      return `${d}Z`;
    };
    const dim = (x1, y1, x2, y2, label, off = 0) => {
      const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
      return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" marker-start="url(#arr)" marker-end="url(#arr)"/>
        <text x="${mx}" y="${my - 10 + off}" text-anchor="middle" stroke="none" fill="#dbe8ff">${label}</text>`;
    };
    const defs = `
      <radialGradient id="bg" cx="45%" cy="40%" r="85%">${stops([0, '#1756b8'], [0.55, '#0e4299'], [1, '#072a66'])}</radialGradient>
      <pattern id="fine" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M24 0H0V24" fill="none" stroke="#fff" stroke-opacity=".08"/></pattern>
      <pattern id="major" width="120" height="120" patternUnits="userSpaceOnUse"><path d="M120 0H0V120" fill="none" stroke="#fff" stroke-opacity=".16" stroke-width="1.4"/></pattern>
      <marker id="arr" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0 1L10 5L0 9z" fill="#dbe8ff"/></marker>
      <pattern id="hatch" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="10" stroke="#dbe8ff" stroke-opacity=".35" stroke-width="1.5"/></pattern>
      <filter id="ink"><feTurbulence type="fractalNoise" baseFrequency=".8" numOctaves="1" seed="3"/><feDisplacementMap in="SourceGraphic" scale="1.6"/></filter>
      <radialGradient id="lamp" cx="70%" cy="25%" r="60%">${stops([0, '#9cc4ff', 0.18], [1, '#9cc4ff', 0])}</radialGradient>
      ${g.defs}`;
    const body = `<rect width="${W}" height="${H}" fill="url(#bg)"/>
      <rect width="${W}" height="${H}" fill="url(#fine)"/><rect width="${W}" height="${H}" fill="url(#major)"/>
      <rect width="${W}" height="${H}" fill="url(#lamp)"/>
      <g fill="none" stroke="#e6efff" stroke-width="2" stroke-opacity=".78" font-family="Consolas, monospace" font-size="17" filter="url(#ink)">
        <g transform="translate(1340 330)">
          <path d="${gear(0, 0, 210, 22, 22)}"/><circle r="150"/><circle r="62"/><circle r="40" stroke-dasharray="10 6"/>
          ${times(6, (i) => { const a = (i / 6) * Math.PI * 2; return `<circle cx="${f(Math.cos(a) * 106)}" cy="${f(Math.sin(a) * 106)}" r="20"/>`; })}
          <line x1="-270" y1="0" x2="270" y2="0" stroke-dasharray="26 8 4 8" stroke-opacity=".5"/><line x1="0" y1="-270" x2="0" y2="270" stroke-dasharray="26 8 4 8" stroke-opacity=".5"/>
          ${dim(-210, 260, 210, 260, 'Ø 420.00')}
        </g>
        <g transform="translate(1640 700)"><path d="${gear(0, 0, 110, 14, 16)}"/><circle r="70"/><circle r="26"/></g>
        <g transform="translate(300 260)">
          <path d="M0 200 L260 50 L520 200 L260 350 Z"/><path d="M0 200 V420 L260 570 V350"/><path d="M520 200 V420 L260 570"/>
          <path d="M80 246 V380 L180 438 V304 Z" fill="url(#hatch)"/>
          <path d="M340 304 L440 246 V380 L340 438 Z"/><path d="M260 50 V0 M240 14 L260 0 L280 14" stroke-opacity=".6"/>
          ${dim(-50, 200, -50, 420, '')}<text x="-62" y="320" text-anchor="end" stroke="none" fill="#dbe8ff">220</text>
          ${dim(0, 470, 260, 620, '')}<text x="110" y="580" stroke="none" fill="#dbe8ff">300 mm</text>
        </g>
        <g transform="translate(760 760)">
          <path d="M0 0 H360 V90 H300 V150 H60 V90 H0 Z"/><circle cx="180" cy="60" r="34"/><line x1="180" y1="-30" x2="180" y2="190" stroke-dasharray="20 6 3 6" stroke-opacity=".5"/>
          ${dim(0, -40, 360, -40, '360.0')}
        </g>
        <path d="M120 960 C 420 860, 620 1040, 980 930" stroke-dasharray="4 7" stroke-opacity=".5"/>
        ${times(14, (i) => `<circle cx="${f(120 + r() * 1700)}" cy="${f(80 + r() * 900)}" r="3" fill="#e6efff" stroke="none" opacity=".5"/>`)}
        <g transform="translate(1440 900)" stroke-opacity=".7"><rect width="440" height="140"/><line x1="0" y1="50" x2="440" y2="50"/><line x1="260" y1="50" x2="260" y2="140"/>
          <text x="20" y="34" stroke="none" fill="#e6efff" font-size="22" letter-spacing="6">LIVERY · ASSEMBLY</text>
          <text x="20" y="84" stroke="none" fill="#dbe8ff">DRAWN  L.V.</text><text x="20" y="118" stroke="none" fill="#dbe8ff">SCALE  1 : 4</text>
          <text x="280" y="84" stroke="none" fill="#dbe8ff">SHEET 04</text><text x="280" y="118" stroke="none" fill="#dbe8ff">REV  C</text></g>
      </g>${g.body}`;
    return doc(defs, body);
  },

  // Pastel Skies: an anime golden-hour sky with towering cumulus and sparkles.
  anime() {
    const r = prng(77), g = grain(0.05);
    const cloud = (cx, cy, w, h, n, seed) => {
      const rr = prng(seed);
      let s = '';
      for (let i = 0; i < n; i++) {
        const t = rr(), x = cx + (rr() - 0.5) * w, y = cy - Math.sin(Math.PI * ((x - cx) / w + 0.5)) * h * (0.4 + rr() * 0.6), rad = 26 + rr() * h * 0.3;
        s += `<circle cx="${f(x)}" cy="${f(y)}" r="${f(rad)}"/>`;
        void t;
      }
      return `<g filter="url(#puff)"><g fill="url(#cl)">${s}</g><g fill="url(#clshade)" opacity=".5">${s}</g></g>`;
    };
    const defs = `
      <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">${stops([0, '#5a74e8'], [0.32, '#9a9cf4'], [0.58, '#f2b6d6'], [0.78, '#ffd2c0'], [1, '#ffe9cf'])}</linearGradient>
      <linearGradient id="cl" x1="0" y1="0" x2="0" y2="1">${stops([0, '#ffffff'], [0.55, '#fff2f6'], [1, '#e7c9ef'])}</linearGradient>
      <linearGradient id="clshade" x1="0" y1="0" x2="0" y2="1">${stops([0.45, '#b9a4ec', 0], [1, '#a58ee3', 0.9])}</linearGradient>
      <filter id="puff" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency="0.018" numOctaves="4" seed="2" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="46" xChannelSelector="R" yChannelSelector="G" result="d"/><feGaussianBlur in="d" stdDeviation="1.6"/></filter>
      <radialGradient id="sun" cx="68%" cy="70%" r="45%">${stops([0, '#fffaf0', 0.95], [0.15, '#ffe3c4', 0.6], [1, '#ffd0d8', 0])}</radialGradient>
      <linearGradient id="hill1" x1="0" y1="0" x2="0" y2="1">${stops([0, '#b79be0'], [1, '#9a86d8'])}</linearGradient>
      <linearGradient id="hill2" x1="0" y1="0" x2="0" y2="1">${stops([0, '#8f7fd1'], [1, '#6d65bf'])}</linearGradient>
      <linearGradient id="ray" x1="0" y1="0" x2="1" y2="0">${stops([0, '#fff', 0], [0.5, '#fff', 0.22], [1, '#fff', 0])}</linearGradient>
      <filter id="rays"><feGaussianBlur stdDeviation="14"/></filter>
      <symbol id="spark" viewBox="-10 -10 20 20"><path d="M0-10 L2 -2 L10 0 L2 2 L0 10 L-2 2 L-10 0 L-2 -2Z" fill="#fff"/></symbol>
      ${g.defs}`;
    const body = `<rect width="${W}" height="${H}" fill="url(#sky)"/>
      <rect width="${W}" height="${H}" fill="url(#sun)"/>
      <g filter="url(#rays)" opacity=".8">${times(9, (i) => { const a = -70 + i * 17 + r() * 6; return `<rect x="1305" y="-40" width="${f(30 + r() * 60)}" height="1100" fill="url(#ray)" transform="rotate(${f(a)} 1305 760)"/>`; })}</g>
      ${cloud(420, 520, 760, 340, 70, 1)}${cloud(1500, 430, 640, 300, 60, 2)}${cloud(980, 700, 900, 160, 56, 3)}
      <g opacity=".85">${cloud(160, 150, 420, 90, 26, 4)}${cloud(1780, 130, 380, 80, 22, 5)}</g>
      <path d="M0 860 C 260 800, 520 840, 760 812 S 1280 770, 1520 820 S 1800 860, 1920 830 V1080 H0Z" fill="url(#hill1)"/>
      <path d="M0 950 C 320 900, 620 960, 980 920 S 1560 900, 1920 960 V1080 H0Z" fill="url(#hill2)"/>
      ${times(40, () => { const s = 6 + r() ** 3 * 22; return `<use href="#spark" x="${f(r() * W)}" y="${f(r() ** 1.4 * 560)}" width="${f(s)}" height="${f(s)}" opacity="${f(0.4 + r() * 0.6)}"/>`; })}
      ${stars(r, 60, 380, 1.2)}${g.body}`;
    return doc(defs, body);
  },

  // Neon Overdrive: outrun sunset, chrome-wire mountains and a glowing grid road.
  neon() {
    const r = prng(9), g = grain(0.07), HZ = 650, VX = 960;
    let grid = '';
    for (let i = 1; i < 26; i++) { const y = HZ + (H - HZ) * (i / 25) ** 2.1; grid += `<line x1="0" y1="${f(y)}" x2="${W}" y2="${f(y)}"/>`; }
    for (let i = -24; i <= 24; i++) grid += `<line x1="${VX}" y1="${HZ}" x2="${VX + i * 170}" y2="${H}"/>`;
    const ridge = (base, amp, step, seed) => { const rr = prng(seed); let d = `M0 ${base}`; for (let x = 0; x <= W; x += step) d += ` L${x} ${f(base - rr() * amp - (Math.abs(x - VX) / W) * amp * 0.9)}`; return `${d} L${W} ${base} Z`; };
    const defs = `
      <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">${stops([0, '#05020b'], [0.35, '#12062a'], [0.55, '#3a0a52'], [0.6, '#6a1066'], [0.602, '#0a0414'], [1, '#07030d'])}</linearGradient>
      <linearGradient id="sun" x1="0" y1="0" x2="0" y2="1">${stops([0, '#ffe66d'], [0.45, '#ff8a3d'], [1, '#ff2bd6'])}</linearGradient>
      <mask id="sunmask"><rect width="${W}" height="${H}" fill="#fff"/>${times(9, (i) => `<rect x="0" y="${f(470 + i * 22 + i * i * 1.2)}" width="${W}" height="${f(3 + i * 1.7)}" fill="#000"/>`)}</mask>
      <filter id="glow" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
      <filter id="halo" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="70"/></filter>
      <linearGradient id="fade" x1="0" y1="0" x2="0" y2="1">${stops([0, '#000', 1], [0.25, '#000', 0])}</linearGradient>
      <linearGradient id="mtn" x1="0" y1="0" x2="0" y2="1">${stops([0, '#1a0830'], [1, '#07030d'])}</linearGradient>
      ${g.defs}`;
    const body = `<rect width="${W}" height="${H}" fill="url(#sky)"/>
      ${stars(r, 220, 560, 1.4, '#e9dcff')}
      <circle cx="${VX}" cy="520" r="330" fill="#ff2bd6" opacity=".45" filter="url(#halo)"/>
      <circle cx="${VX}" cy="500" r="250" fill="url(#sun)" mask="url(#sunmask)"/>
      <path d="${ridge(HZ, 190, 64, 4)}" fill="url(#mtn)" stroke="#00f0ff" stroke-width="1.6" stroke-opacity=".75" filter="url(#glow)"/>
      <path d="${ridge(HZ, 90, 38, 6)}" fill="#0b0418" stroke="#ff2bd6" stroke-width="1.4" stroke-opacity=".8" filter="url(#glow)"/>
      <rect x="0" y="${HZ}" width="${W}" height="${H - HZ}" fill="#0a0414"/>
      <g stroke="#ff2bd6" stroke-width="2" stroke-opacity=".85" filter="url(#glow)">${grid}</g>
      <line x1="0" y1="${HZ}" x2="${W}" y2="${HZ}" stroke="#00f0ff" stroke-width="2.5" filter="url(#glow)"/>
      <rect x="0" y="${HZ}" width="${W}" height="${H - HZ}" fill="url(#fade)"/>
      ${g.body}`;
    return doc(defs, body);
  },

  // Kapow Comic: halftone sunburst, a KAPOW starburst and a speech balloon.
  comic() {
    const r = prng(3), CX = 1340, CY = 470;
    let rays = '';
    for (let i = 0; i < 36; i++) {
      const a1 = (i / 36) * Math.PI * 2, a2 = ((i + 0.5) / 36) * Math.PI * 2, R = 2600;
      rays += `<polygon points="${CX},${CY} ${f(CX + Math.cos(a1) * R)},${f(CY + Math.sin(a1) * R)} ${f(CX + Math.cos(a2) * R)},${f(CY + Math.sin(a2) * R)}"/>`;
    }
    let dots = '';
    for (let y = 0; y < H + 20; y += 20) for (let x = (y / 20) % 2 ? 10 : 0; x < W + 20; x += 20) {
      const d = Math.hypot(x - CX, y - CY) / 1400, rad = Math.max(0, 7.2 * (d - 0.15));
      if (rad > 0.5) dots += `<circle cx="${x}" cy="${y}" r="${f(Math.min(rad, 8.6))}"/>`;
    }
    const burst = (cx, cy, R1, R2, n, rot) => { let d = ''; for (let i = 0; i < n * 2; i++) { const a = (i / (n * 2)) * Math.PI * 2 + rot, rad = i % 2 ? R2 * (0.86 + r() * 0.2) : R1 * (0.85 + r() * 0.3); d += `${i ? 'L' : 'M'}${f(cx + Math.cos(a) * rad)},${f(cy + Math.sin(a) * rad)}`; } return `${d}Z`; };
    const defs = `
      <linearGradient id="paper" x1="0" y1="0" x2="1" y2="1">${stops([0, '#fffaf0'], [1, '#fbefd0'])}</linearGradient>
      <radialGradient id="rayfade" cx="${CX / W}" cy="${CY / H}" r="0.9">${stops([0, '#fff', 1], [0.7, '#fff', 0.35], [1, '#fff', 0])}</radialGradient>
      <mask id="rm"><rect width="${W}" height="${H}" fill="url(#rayfade)"/></mask>
      <filter id="print"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="5"/><feColorMatrix type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -.9 .55"/><feComposite in2="SourceGraphic" operator="in"/></filter>`;
    const body = `<rect width="${W}" height="${H}" fill="url(#paper)"/>
      <g fill="#ffe14d" mask="url(#rm)">${rays}</g>
      <g fill="#ff8a3d" opacity=".16">${dots}</g>
      <g stroke="#111" stroke-width="4" stroke-linecap="round" opacity=".7">${times(26, () => { const a = r() * Math.PI * 2, d1 = 520 + r() * 260, d2 = d1 + 80 + r() * 160; return `<line x1="${f(CX + Math.cos(a) * d1)}" y1="${f(CY + Math.sin(a) * d1)}" x2="${f(CX + Math.cos(a) * d2)}" y2="${f(CY + Math.sin(a) * d2)}"/>`; })}</g>
      <path d="${burst(CX, CY, 330, 205, 14, 0.2)}" fill="#111" transform="translate(16 18)"/>
      <path d="${burst(CX, CY, 330, 205, 14, 0.2)}" fill="#e63946" stroke="#111" stroke-width="9" stroke-linejoin="round"/>
      <path d="${burst(CX, CY, 225, 150, 14, 0.42)}" fill="#ffd60a" stroke="#111" stroke-width="6" stroke-linejoin="round"/>
      <g transform="rotate(-9 ${CX} ${CY})" font-family="Impact, 'Arial Black', sans-serif" font-size="150" text-anchor="middle">
        <text x="${CX + 9}" y="${CY + 62}" fill="#111">KAPOW!</text>
        <text x="${CX}" y="${CY + 52}" fill="#fff" stroke="#111" stroke-width="7" paint-order="stroke">KAPOW!</text></g>
      <g transform="translate(330 220)">
        <path d="M0 110 C 0 20, 120 -10, 280 -10 S 560 20, 560 110 S 440 230, 280 230 C 230 230, 190 226, 150 218 L 40 300 L 80 205 C 30 185, 0 150, 0 110Z" fill="#111" transform="translate(12 14)"/>
        <path d="M0 110 C 0 20, 120 -10, 280 -10 S 560 20, 560 110 S 440 230, 280 230 C 230 230, 190 226, 150 218 L 40 300 L 80 205 C 30 185, 0 150, 0 110Z" fill="#fff" stroke="#111" stroke-width="7" stroke-linejoin="round"/>
        <text x="280" y="140" text-anchor="middle" font-family="'Comic Sans MS', 'Segoe Print', sans-serif" font-weight="700" font-size="74" fill="#111">WHOA!!</text></g>
      <g transform="translate(150 760) rotate(-6)"><rect width="420" height="120" fill="#111" transform="translate(10 10)"/><rect width="420" height="120" fill="#fff8d6" stroke="#111" stroke-width="6"/>
        <text x="24" y="80" font-family="'Comic Sans MS', sans-serif" font-weight="700" font-size="46" fill="#111">MEANWHILE...</text></g>
      <rect width="${W}" height="${H}" fill="#000" filter="url(#print)" opacity=".05"/>
      <rect x="10" y="10" width="${W - 20}" height="${H - 20}" fill="none" stroke="#111" stroke-width="10"/>`;
    return doc(defs, body);
  },

  // Lo-fi Dusk: a purple-peach sunset over a quiet city, windows coming on.
  'lofi-dusk'() {
    const r = prng(21), g = grain(0.1, 0.75), HZ = 800;
    const skyline = (base, minH, maxH, wMin, wMax, fill, lit, seed) => {
      const rr = prng(seed); let s = '', win = '';
      for (let x = -20; x < W + 40;) {
        const w = wMin + rr() * (wMax - wMin), h = minH + rr() ** 1.5 * (maxH - minH), top = base - h;
        s += `<rect x="${f(x)}" y="${f(top)}" width="${f(w)}" height="${f(H - top)}"/>`;
        if (rr() < 0.25) s += `<rect x="${f(x + w * 0.45)}" y="${f(top - 40 - rr() * 50)}" width="3" height="90"/>`;
        if (rr() < 0.12) s += `<rect x="${f(x + w * 0.2)}" y="${f(top - 34)}" width="${f(w * 0.5)}" height="34" rx="4"/>`;
        if (lit) for (let wy = top + 14; wy < H - 10; wy += 22) for (let wx = x + 8; wx < x + w - 12; wx += 18) if (rr() < lit) win += `<rect x="${f(wx)}" y="${f(wy)}" width="8" height="11" opacity="${f(0.45 + rr() * 0.55)}"/>`;
        x += w + rr() * 6;
      }
      return `<g fill="${fill}">${s}</g><g fill="#ffc98a" filter="url(#wglow)">${win}</g>`;
    };
    const defs = `
      <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">${stops([0, '#14122e'], [0.3, '#2e2558'], [0.52, '#6b3c78'], [0.66, '#c45f7a'], [0.76, '#f0906e'], [0.84, '#f8b67c'])}</linearGradient>
      <radialGradient id="sunc" cx="50%" cy="50%" r="50%">${stops([0, '#fff3dc'], [0.7, '#ffd3a0'], [1, '#ffb07c'])}</radialGradient>
      <filter id="halo" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="80"/></filter>
      <filter id="streak" x="-20%" y="-200%" width="140%" height="500%"><feGaussianBlur stdDeviation="10 3"/></filter>
      <filter id="wglow" x="-5%" y="-5%" width="110%" height="110%"><feGaussianBlur stdDeviation="1.6" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
      <linearGradient id="haze" x1="0" y1="0" x2="0" y2="1">${stops([0, '#f5a07a', 0], [0.5, '#e7808a', 0.35], [1, '#e7808a', 0])}</linearGradient>
      <mask id="sunbands"><rect width="${W}" height="${H}" fill="#fff"/>${times(5, (i) => `<rect x="0" y="${640 + i * 26}" width="${W}" height="${4 + i * 2}" fill="#000"/>`)}</mask>
      ${g.defs}`;
    const body = `<rect width="${W}" height="${H}" fill="url(#sky)"/>
      ${stars(r, 160, 420, 1.3, '#ffeedd')}
      <circle cx="1290" cy="640" r="260" fill="#ff9e7a" opacity=".55" filter="url(#halo)"/>
      <circle cx="1290" cy="640" r="165" fill="url(#sunc)" mask="url(#sunbands)"/>
      <g filter="url(#streak)">${times(14, () => { const y = 300 + r() * 420, w = 300 + r() * 700; return `<ellipse cx="${f(r() * W)}" cy="${f(y)}" rx="${f(w)}" ry="${f(6 + r() * 14)}" fill="${y > 560 ? '#ffb08f' : '#a66da6'}" opacity="${f(0.25 + r() * 0.35)}"/>`; })}</g>
      <rect x="0" y="560" width="${W}" height="300" fill="url(#haze)"/>
      ${skyline(HZ - 10, 80, 260, 50, 120, '#5a3a6e', 0, 1)}
      ${skyline(HZ + 30, 60, 330, 60, 150, '#2f2246', 0.12, 2)}
      ${skyline(HZ + 110, 40, 420, 80, 190, '#150f24', 0.22, 3)}
      <path d="M-20 300 C 400 380, 700 390, 1000 360 S 1600 320, 1960 380" fill="none" stroke="#0c0916" stroke-width="2.4" opacity=".85"/>
      <path d="M-20 330 C 400 420, 760 430, 1000 400 S 1600 360, 1960 420" fill="none" stroke="#0c0916" stroke-width="2" opacity=".75"/>
      ${times(5, (i) => { const x = 520 + i * 46 + r() * 20; return `<ellipse cx="${f(x)}" cy="${f(392 - i * 1.5)}" rx="7" ry="9" fill="#0c0916"/>`; })}
      ${g.body}`;
    return doc(defs, body);
  },

  // Aurora Borealis: emerald and violet curtains over a still mountain lake.
  aurora() {
    const r = prng(64), g = grain(0.07), HZ = 760;
    const ribbon = (seed, baseY, amp, hMin, hMax, w = 5) => {
      const rr = prng(seed); let s = '';
      const ph = rr() * 6, ph2 = rr() * 6;
      for (let x = -60; x < W + 60; x += w - 1) {
        const y = baseY + Math.sin(x / 380 + ph) * amp + Math.sin(x / 130 + ph2) * amp * 0.28;
        const n = 0.5 + 0.5 * Math.sin(x / 23 + ph2) * Math.sin(x / 61 + ph);
        const h = hMin + (hMax - hMin) * (0.4 + 0.6 * n) * (0.7 + rr() * 0.3);
        s += `<rect x="${x}" y="${f(y - h)}" width="${w}" height="${f(h)}" opacity="${f(0.25 + 0.75 * n * (0.6 + rr() * 0.4))}"/>`;
      }
      return s;
    };
    const ridge = (base, amp, step, seed) => { const rr = prng(seed); let d = `M-10 ${base}`, y = base - amp * 0.4; for (let x = -10; x <= W + 10; x += step) { y = Math.min(base - 10, Math.max(base - amp, y + (rr() - 0.5) * amp * 0.55)); d += ` L${x} ${f(y)}`; } return `${d} L${W + 10} ${base} Z`; };
    const curtains = `<g fill="url(#cur)" filter="url(#ab)">${ribbon(1, 420, 90, 120, 360)}${ribbon(2, 520, 60, 80, 240)}</g>
      <g fill="url(#cur2)" filter="url(#ab)" opacity=".8">${ribbon(3, 300, 110, 90, 300)}</g>`;
    const mtn = `<path d="${ridge(HZ, 300, 34, 5)}" fill="#0b1a2b"/><path d="${ridge(HZ, 160, 26, 9)}" fill="#050c17"/>`;
    const defs = `
      <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">${stops([0, '#02050d'], [0.45, '#06132a'], [0.7, '#0b2a3d'])}</linearGradient>
      <linearGradient id="cur" x1="0" y1="0" x2="0" y2="1">${stops([0, '#7b5cff', 0], [0.45, '#38d9c4', 0.35], [0.85, '#3dffa8', 0.9], [1, '#c9ffe6', 1])}</linearGradient>
      <linearGradient id="cur2" x1="0" y1="0" x2="0" y2="1">${stops([0, '#ff5cc8', 0], [0.5, '#a15cff', 0.4], [1, '#5cf2ff', 0.85])}</linearGradient>
      <filter id="ab" x="-5%" y="-30%" width="110%" height="160%"><feGaussianBlur stdDeviation="3 1" result="a"/><feGaussianBlur in="SourceGraphic" stdDeviation="28" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="a"/></feMerge></filter>
      <filter id="refl"><feGaussianBlur stdDeviation="6 14"/></filter>
      <linearGradient id="lake" x1="0" y1="0" x2="0" y2="1">${stops([0, '#071827', 0.55], [1, '#02060c', 0.95])}</linearGradient>
      <linearGradient id="snow" x1="0" y1="0" x2="0" y2="1">${stops([0, '#9fc4d8', 0.35], [1, '#9fc4d8', 0])}</linearGradient>
      ${g.defs}`;
    const body = `<rect width="${W}" height="${H}" fill="url(#sky)"/>
      ${stars(r, 380, 700, 1.6, '#e8f4ff')}
      ${curtains}
      ${mtn}
      <path d="${ridge(HZ, 300, 34, 5)}" fill="url(#snow)" opacity=".5"/>
      <rect x="0" y="${HZ}" width="${W}" height="${H - HZ}" fill="#03080f"/>
      <g transform="translate(0 ${HZ * 2}) scale(1 -1)" filter="url(#refl)" opacity=".42">${curtains}${mtn}</g>
      <rect x="0" y="${HZ}" width="${W}" height="${H - HZ}" fill="url(#lake)"/>
      <g stroke="#bff7e0" stroke-opacity=".12">${times(26, () => { const y = HZ + 10 + r() ** 1.5 * 300, x = r() * W; return `<line x1="${f(x)}" y1="${f(y)}" x2="${f(x + 80 + r() * 260)}" y2="${f(y)}"/>`; })}</g>
      ${g.body}`;
    return doc(defs, body);
  },

  // Sakura Moon: blossoming branches across a great pale moon, petals adrift.
  'sakura-moon'() {
    const r = prng(108), g = grain(0.07);
    let wood = '', blooms = '';
    const branch = (x, y, ang, len, w, depth) => {
      const ex = x + Math.cos(ang) * len, ey = y + Math.sin(ang) * len, bend = (r() - 0.5) * len * 0.4;
      const mx = (x + ex) / 2 + Math.cos(ang + Math.PI / 2) * bend, my = (y + ey) / 2 + Math.sin(ang + Math.PI / 2) * bend;
      wood += `<path d="M${f(x)} ${f(y)} Q${f(mx)} ${f(my)} ${f(ex)} ${f(ey)}" stroke-width="${f(w)}"/>`;
      if (depth <= 2) for (let i = 0; i < 6 + depth * 3; i++) {
        const t = r(), bx = x + (ex - x) * t + (r() - 0.5) * 50, by = y + (ey - y) * t + (r() - 0.5) * 50, s = 10 + r() * 16;
        blooms += `<use href="#fl" x="${f(bx - s / 2)}" y="${f(by - s / 2)}" width="${f(s)}" height="${f(s)}" fill="${r() < 0.5 ? '#ffc4dc' : r() < 0.6 ? '#ff9cc6' : '#fde4ee'}" opacity="${f(0.65 + r() * 0.35)}" transform="rotate(${f(r() * 72)} ${f(bx)} ${f(by)})"/>`;
      }
      if (depth > 0) {
        const kids = depth > 3 ? 2 : 2 + (r() < 0.4 ? 1 : 0);
        for (let k = 0; k < kids; k++) branch(ex, ey, ang + (k - (kids - 1) / 2) * (0.5 + r() * 0.4) + (r() - 0.5) * 0.3, len * (0.62 + r() * 0.16), w * 0.62, depth - 1);
      }
    };
    branch(-40, 120, 0.18, 360, 30, 6);
    branch(W + 40, 1040, Math.PI + 0.32, 300, 34, 5);
    branch(-30, 1000, -0.5, 240, 22, 5);
    const defs = `
      <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">${stops([0, '#0d0a20'], [0.5, '#22163f'], [1, '#3d1d4c'])}</linearGradient>
      <radialGradient id="moon" cx="44%" cy="40%" r="60%">${stops([0, '#fffaf2'], [0.7, '#f7e6e4'], [1, '#e6cfd8'])}</radialGradient>
      <filter id="halo" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="70"/></filter>
      <filter id="soft"><feGaussianBlur stdDeviation="1.1"/></filter>
      <filter id="bokeh"><feGaussianBlur stdDeviation="16"/></filter>
      <filter id="cloud" x="-20%" y="-200%" width="140%" height="500%"><feGaussianBlur stdDeviation="18 6"/></filter>
      <symbol id="fl" viewBox="-12 -12 24 24">${times(5, (i) => `<ellipse cx="0" cy="-6" rx="4.6" ry="6.4" transform="rotate(${i * 72})"/>`)}<circle r="2.2" fill="#ff6fa8"/></symbol>
      <symbol id="pt" viewBox="-6 -4 12 8"><path d="M-6 0 C -3 -5, 3 -5, 6 0 C 3 4, -3 4, -6 0Z"/></symbol>
      ${g.defs}`;
    const body = `<rect width="${W}" height="${H}" fill="url(#sky)"/>
      ${stars(r, 160, 650, 1.2, '#ffe9f3')}
      <circle cx="1240" cy="380" r="300" fill="#f3b7d4" opacity=".28" filter="url(#halo)"/>
      <circle cx="1240" cy="380" r="170" fill="url(#moon)"/>
      <g fill="#c9a9bb" opacity=".16" filter="url(#bokeh)">${times(7, () => `<circle cx="${f(1150 + r() * 180)}" cy="${f(300 + r() * 170)}" r="${f(8 + r() * 24)}"/>`)}</g>
      <g filter="url(#cloud)">${times(6, (i) => `<ellipse cx="${f(900 + r() * 700)}" cy="${f(360 + i * 34 + r() * 30)}" rx="${f(200 + r() * 260)}" ry="9" fill="#4a2c5e" opacity=".55"/>`)}</g>
      <path d="M0 900 C 220 860, 420 880, 640 850 S 1060 830, 1300 870 S 1700 840, 1920 880 V1080 H0Z" fill="#1d1230"/>
      <g fill="#140b22"><path d="M1530 870 L1530 790 L1500 790 L1560 760 L1620 790 L1590 790 L1590 870Z"/><path d="M1505 770 L1560 735 L1615 770 Z"/><path d="M1520 745 L1560 715 L1600 745Z"/><rect x="1557" y="690" width="6" height="30"/></g>
      <g fill="#ff9cc6" filter="url(#bokeh)" opacity=".35">${times(26, () => `<circle cx="${f(r() * W)}" cy="${f(r() * H)}" r="${f(10 + r() * 30)}"/>`)}</g>
      <g fill="none" stroke="#120914" stroke-linecap="round">${wood}</g>
      <g filter="url(#soft)">${blooms}</g>
      ${times(90, () => { const s = 8 + r() * 14, x = r() * W, y = r() * H; return `<use href="#pt" x="${f(x)}" y="${f(y)}" width="${f(s)}" height="${f(s * 0.7)}" fill="${r() < 0.5 ? '#ffc4dc' : '#ffa6cc'}" opacity="${f(0.45 + r() * 0.5)}" transform="rotate(${f(r() * 360)} ${f(x + s / 2)} ${f(y + s / 3)})"/>`; })}
      ${g.body}`;
    return doc(defs, body);
  },
};

// ---------- render ----------
// Average luma. A single 4K -> 1x1 area scale is unreliable in swscale, so step down through 96x54.
const luma = (file) => execFileSync(FFMPEG, ['-v', 'error', '-i', file, '-vf', 'scale=96:54:flags=area,scale=1:1:flags=area,format=gray', '-f', 'rawvideo', '-'])[0];

async function main() {
  const args = process.argv.slice(2), write = args.includes('--write');
  const only = args.filter((a) => !a.startsWith('--'));
  const ids = only.length ? only : Object.keys(scenes);
  for (const id of ids) if (!scenes[id]) throw new Error(`no scene for ${id}`);
  mkdirSync(OUT, { recursive: true });
  const tmp = join(tmpdir(), `livery-art-${process.pid}`);
  mkdirSync(tmp, { recursive: true });
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 2 });
  const result = {};
  try {
    for (const id of ids) {
      const t0 = Date.now();
      await page.setContent(scenes[id](), { waitUntil: 'load' });
      await page.evaluate(() => document.fonts.ready);
      const png = join(tmp, `${id}.png`);
      await page.screenshot({ path: png, type: 'png', timeout: 120000 });
      const jpg = join(OUT, `${id}.jpg`), thumb = join(OUT, `${id}-thumb.jpg`);
      // -q:v 2 is libjpeg quality ~90 in ffmpeg's mjpeg encoder.
      execFileSync(FFMPEG, ['-v', 'error', '-y', '-i', png, '-q:v', '2', '-pix_fmt', 'yuvj420p', jpg]);
      execFileSync(FFMPEG, ['-v', 'error', '-y', '-i', png, '-vf', 'scale=640:360:flags=lanczos', '-q:v', '3', thumb]);
      result[id] = luma(jpg);
      console.log(`${id.padEnd(12)} luma ${String(result[id]).padStart(3)}  ${Date.now() - t0} ms`);
    }
  } finally {
    await browser.close();
    rmSync(tmp, { recursive: true, force: true });
  }
  if (write) {
    let src = readFileSync(THEMES_FILE, 'utf8');
    for (const [id, l] of Object.entries(result)) {
      const re = new RegExp(`(id: "${id}"[\\s\\S]*?wallLuma: )\\d+`);
      if (!re.test(src)) throw new Error(`wallLuma for ${id} not found in themes.ts`);
      src = src.replace(re, `$1${l}`);
    }
    writeFileSync(THEMES_FILE, src);
    console.log('wallLuma written to shared/themes.ts');
  }
  console.log(JSON.stringify(result));
}

main().catch((e) => { console.error(e); process.exit(1); });
