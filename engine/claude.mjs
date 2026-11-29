import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { findFfmpegPath } from './wallpaper/video-optimizer.mjs';

/**
 * Claude Desktop through Claude Code's official theme API (the route Prism Themes uses since Claude Desktop 6.28899
 * stopped loading page extensions). Livery installs a small Claude Code plugin (claude-plugin/) once, and keeps
 * %APPDATA%\Livery\claude-look.json up to date; the plugin applies it in Claude's Code tab in under a second.
 *
 * The official backdrop allows SVG only (no images, data: or base64), so the wallpaper becomes the finest colour
 * grid that fits Claude's 131,072-character limit (one path of runs per colour), blurred by Livery's own blur.
 */
// Pixels are read once per wallpaper at the largest size; smaller grids are averaged from them.
const MAX_W = 192;
const MAX_H = 108;
const GRIDS = [[192, 108], [160, 90], [128, 72], [112, 63], [96, 54], [80, 45], [64, 36], [48, 27]];
const SVG_LIMIT = 124000;

function run(file, args, opts = {}) {
  return new Promise((resolve) => {
    execFile(file, args, { windowsHide: true, timeout: 120000, maxBuffer: 16 * 1024 * 1024, ...opts }, (err, stdout, stderr) =>
      resolve({ ok: !err, out: String(stdout || ''), err: String(stderr || err?.message || '') }),
    );
  });
}

const hex2 = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
const toHex = ([r, g, b]) => `#${hex2(r)}${hex2(g)}${hex2(b)}`;

const pixelCache = new Map();

async function pixels(file) {
  if (!file || !fs.existsSync(file)) return undefined;
  const st = fs.statSync(file);
  const key = `${file}|${st.size}|${st.mtimeMs}`;
  if (pixelCache.has(key)) return pixelCache.get(key);
  const ff = findFfmpegPath();
  if (!ff) return undefined;
  const res = await new Promise((resolve) => {
    execFile(ff, ['-v', 'error', '-i', file, '-frames:v', '1', '-vf', `scale=${MAX_W}:${MAX_H}:force_original_aspect_ratio=increase:flags=area,crop=${MAX_W}:${MAX_H}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { windowsHide: true, timeout: 30000, encoding: 'buffer', maxBuffer: 1 << 20 }, (err, out) => resolve(err ? null : out));
  });
  if (!res || res.length < MAX_W * MAX_H * 3) return undefined;
  if (pixelCache.size > 30) pixelCache.clear();
  pixelCache.set(key, res);
  return res;
}

/** Box-averages the source pixels down to a cols×rows grid, quantised so neighbouring cells merge into runs. */
function grid(src, cols, rows, q) {
  const out = new Array(cols * rows);
  for (let y = 0; y < rows; y++) {
    const y0 = Math.floor((y * MAX_H) / rows), y1 = Math.max(y0 + 1, Math.floor(((y + 1) * MAX_H) / rows));
    for (let x = 0; x < cols; x++) {
      const x0 = Math.floor((x * MAX_W) / cols), x1 = Math.max(x0 + 1, Math.floor(((x + 1) * MAX_W) / cols));
      let r = 0, g = 0, b = 0, n = 0;
      for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) { const i = (yy * MAX_W + xx) * 3; r += src[i]; g += src[i + 1]; b += src[i + 2]; n++; }
      const k = (v) => Math.min(255, Math.round(v / n / q) * q);
      out[y * cols + x] = toHex([k(r), k(g), k(b)]);
    }
  }
  return out;
}

/** One path per colour, each a list of horizontal runs: far smaller than a rect per cell. */
function encode(cells, cols, rows) {
  const byColour = new Map();
  for (let y = 0; y < rows; y++) {
    let x = 0;
    while (x < cols) {
      const c = cells[y * cols + x];
      let e = x + 1;
      while (e < cols && cells[y * cols + e] === c) e++;
      byColour.set(c, (byColour.get(c) || '') + `M${x} ${y}h${e - x}v1h-${e - x}z`);
      x = e;
    }
  }
  let body = '';
  for (const [c, d] of byColour) body += `<path fill="${c}" d="${d}"/>`;
  return body;
}

/**
 * The wallpaper as an SVG Claude can draw: as fine a colour grid as fits Claude's size limit, blurred by Livery's
 * blur setting (a little at 0, just enough to hide the grid), with Livery's opacity and dim on top.
 */
const svgMemo = new Map();
export async function wallpaperSvg(file, { blur = 0, dim = 0, opacity = 1, bg = '#000000' } = {}) {
  const src = await pixels(file).catch(() => undefined);
  if (!src) return undefined;
  const memo = JSON.stringify([file, blur, dim, opacity, bg, src.length]);
  if (svgMemo.has(memo)) return svgMemo.get(memo);
  const svg = makeGridSvg(src, { blur, dim, opacity, bg });
  if (svgMemo.size > 12) svgMemo.clear();
  svgMemo.set(memo, svg);
  return svg;
}

function makeGridSvg(src, { blur, dim, opacity, bg }) {
  for (const [cols, rows] of GRIDS) {
    for (const q of [4, 8, 12]) {
      const body = encode(grid(src, cols, rows, q), cols, rows);
      // Livery's blur is CSS pixels on a ~1920 px wide window; one grid cell is 1920/cols of them.
      const sd = Math.max(0.6, (blur * cols) / 1920).toFixed(2);
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${cols} ${rows}" preserveAspectRatio="xMidYMid slice">` +
        `<defs><filter id="b" x="0" y="0" width="1" height="1"><feGaussianBlur stdDeviation="${sd}" edgeMode="duplicate"/></filter></defs>` +
        `<rect width="${cols}" height="${rows}" fill="${bg}"/>` +
        `<g filter="url(#b)" opacity="${Math.max(0, Math.min(1, opacity)).toFixed(2)}" shape-rendering="crispEdges">${body}</g>` +
        (dim > 0 ? `<rect width="${cols}" height="${rows}" fill="#000" opacity="${Math.min(0.9, dim).toFixed(2)}"/>` : '') +
        '</svg>';
      if (svg.length <= SVG_LIMIT) return svg;
    }
  }
  return undefined;
}

/**
 * The sharp picture for Claude: Prism's keyframe codec (engine/ka2, MIT) codes the wallpaper as 1280 × 760 inside an
 * SVG that Claude's backdrop accepts, and the plugin's shader decodes it on the GPU. Encoding takes about a minute,
 * so it runs once per wallpaper in the background at low priority and is cached in %APPDATA%\Livery\claude-pics.
 */
const PIC_KEEP = 24;
let picJob = null; // { id, promise }
let picWanted = null; // { file, dataDir, res, log, done } (only the newest request waits)

const picId = (file) => {
  const st = fs.statSync(file);
  return crypto.createHash('sha1').update(`${file}|${st.size}|${st.mtimeMs}|ka2-1`).digest('hex').slice(0, 16);
};

/** The coded picture when it is ready; otherwise starts it (newest wins) and calls done() when it lands. */
export function pictureKey(file, { dataDir, res, log, done }) {
  if (!file || !fs.existsSync(file)) return undefined;
  const id = picId(file);
  const out = path.join(dataDir, 'claude-pics', `${id}.svg`);
  if (fs.existsSync(out)) {
    try { fs.utimesSync(out, new Date(), new Date()); } catch { /* keep */ }
    return fs.readFileSync(out, 'utf8');
  }
  picWanted = { file, id, out, dataDir, res, log, done };
  if (!picJob) void nextPicture();
  return undefined;
}

async function nextPicture() {
  const w = picWanted;
  picWanted = null;
  if (!w) return;
  picJob = w;
  try {
    await encodePicture(w);
    w.done?.();
  } catch (e) {
    w.log?.warn?.(`claude picture: ${String(e?.message || e).slice(0, 200)}`);
  } finally {
    picJob = null;
    if (picWanted) void nextPicture();
  }
}

async function encodePicture({ file, out, dataDir, res, log }) {
  const ff = findFfmpegPath();
  const enc = path.join(res, 'ka2', 'ka2-enc.mjs');
  if (!ff || !fs.existsSync(enc)) throw new Error('encoder or ffmpeg missing');
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'livery-pic-'));
  const started = Date.now();
  try {
    const ref = path.join(work, 'ref.rgb');
    // Prism's keyframe: cropped to the window's 800:475 shape, 1920 × 1140.
    const crop = "crop='min(iw,ih*800/475)':'min(ih,iw*475/800)',scale=1920:1140:flags=lanczos";
    const a = await run(ff, ['-v', 'error', '-y', '-i', file, '-vf', crop, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', ref], { timeout: 60000 });
    if (!a.ok) throw new Error(`keyframe: ${a.err.slice(0, 160)}`);
    const svg = path.join(work, 'key.svg');
    const child = execFile(process.execPath, [enc, ref, '1920', '1140', path.join(res, 'ka2', 'still-pack.json'), svg, path.join(work, 'preview.png')], {
      windowsHide: true, timeout: 20 * 60000, maxBuffer: 16 * 1024 * 1024, cwd: work,
      env: { ...process.env, CAP: '255', QTAB: path.join(res, 'ka2', 'q20-14.json') },
    });
    // Background work: the encoder never competes with the apps the person is using.
    try { os.setPriority(child.pid, os.constants.priority.PRIORITY_LOW); } catch { /* best effort */ }
    const text = await new Promise((resolve, reject) => {
      let s = '';
      child.stdout?.on('data', (d) => { s += d; });
      child.stderr?.on('data', (d) => { s += d; });
      child.on('error', reject);
      child.on('close', (code) => (code === 0 ? resolve(s) : reject(new Error(`encoder exit ${code}: ${s.trim().split('\n').slice(-2).join(' ')}`))));
    });
    const m = /decode mismatches (\d+), PSNR ([\d.]+) dB/.exec(text);
    if (!m || +m[1] !== 0 || !fs.existsSync(svg)) throw new Error('the coded picture did not decode exactly');
    const body = fs.readFileSync(svg, 'utf8');
    if (body.length > 131072) throw new Error(`coded picture too large (${body.length})`);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(`${out}.tmp`, body);
    fs.renameSync(`${out}.tmp`, out);
    prunePictures(path.dirname(out));
    log?.info?.(`claude picture ready in ${Math.round((Date.now() - started) / 1000)} s (${m[2]} dB)`);
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}

function prunePictures(dir) {
  try {
    const files = fs.readdirSync(dir).filter((f) => f.endsWith('.svg')).map((f) => ({ f, t: fs.statSync(path.join(dir, f)).mtimeMs })).sort((a, b) => b.t - a.t);
    for (const { f } of files.slice(PIC_KEEP)) fs.rmSync(path.join(dir, f), { force: true });
  } catch { /* best effort */ }
}

/**
 * Whether Windows' "Animation effects" is on. With it off, Claude Desktop draws no backdrop shaders, so the coded
 * picture would show as a flat colour: Livery then sends the colour grid only. Checked at most every 30 s.
 */
let animCache = { at: 0, on: true };
export async function animationsOn() {
  if (process.platform !== 'win32') return true;
  if (Date.now() - animCache.at < 30000) return animCache.on;
  const ps = 'Add-Type -MemberDefinition \'[DllImport("user32.dll")] public static extern bool SystemParametersInfo(uint a, uint b, ref bool c, uint d);\' -Name SPI -Namespace LV; $v=$false; [void][LV.SPI]::SystemParametersInfo(0x1042, 0, [ref]$v, 0); $v';
  const r = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { timeout: 15000 });
  animCache = { at: Date.now(), on: r.ok ? !/False/i.test(r.out) : animCache.on };
  return animCache.on;
}

/** Writes the look file only when its content changed (the plugin polls its mtime). */
export function writeClaudeLook(dataDir, look) {
  const file = path.join(dataDir, 'claude-look.json');
  const body = JSON.stringify(look);
  try {
    if (fs.existsSync(file) && fs.readFileSync(file, 'utf8') === body) return false;
    fs.writeFileSync(`${file}.tmp`, body);
    fs.renameSync(`${file}.tmp`, file);
    return true;
  } catch {
    return false;
  }
}

export const lookVersion = (obj) => crypto.createHash('sha1').update(JSON.stringify(obj)).digest('hex').slice(0, 12);

function claudeCli() {
  const candidates = [
    path.join(os.homedir(), '.local', 'bin', 'claude.exe'),
    path.join(os.homedir(), '.local', 'bin', 'claude'),
    path.join(process.env.APPDATA || '', 'npm', 'claude.cmd'),
  ];
  return candidates.find((c) => c && fs.existsSync(c)) || '';
}

/** The installed plugin version for this Windows user, or '' when it is not installed. */
export function claudePluginVersion() {
  try {
    const j = JSON.parse(fs.readFileSync(path.join(os.homedir(), '.claude', 'plugins', 'installed_plugins.json'), 'utf8'));
    const e = (j.plugins || j)['livery-claude@livery'];
    return Array.isArray(e) && e[0]?.version ? String(e[0].version) : JSON.stringify(j).includes('livery-claude@livery') ? '0' : '';
  } catch {
    return '';
  }
}
export const claudePluginInstalled = () => Boolean(claudePluginVersion());

/**
 * Installs Livery's Claude Code plugin from the bundled marketplace folder, once. Uses the Claude Code CLI the user
 * already has; without it, Studio shows the one manual step (Plugins → Add marketplace → this folder).
 */
export async function ensureClaudePlugin(pluginDir, log) {
  let bundled = '';
  try { bundled = JSON.parse(fs.readFileSync(path.join(pluginDir, '.claude-plugin', 'plugin.json'), 'utf8')).version || ''; } catch { /* missing */ }
  const have = claudePluginVersion();
  if (have && have === bundled) return { ok: true, already: true };
  const cli = claudeCli();
  if (!cli || !fs.existsSync(path.join(pluginDir, '.claude-plugin', 'marketplace.json'))) return { ok: false, reason: cli ? 'plugin folder missing' : 'Claude Code CLI not found' };
  const shell = cli.endsWith('.cmd');
  const add = await run(cli, ['plugin', 'marketplace', 'add', pluginDir], { shell });
  if (!add.ok && !/already/i.test(add.err + add.out)) log?.warn?.(`claude plugin marketplace add: ${add.err.slice(0, 200)}`);
  // A newer Livery ships a newer plugin: refresh the marketplace copy and update in place.
  if (have) await run(cli, ['plugin', 'marketplace', 'update', 'livery'], { shell });
  const inst = await run(cli, ['plugin', have ? 'update' : 'install', 'livery-claude@livery'], { shell });
  const ok = inst.ok || claudePluginInstalled();
  log?.info?.(`claude plugin install: ${ok ? 'installed' : inst.err.slice(0, 200)}`);
  return { ok, reason: ok ? '' : inst.err.slice(0, 200) };
}
