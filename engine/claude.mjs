import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { findFfmpegPath } from './wallpaper/video-optimizer.mjs';

/**
 * Claude Desktop through Claude Code's official theme API (the route Prism Themes uses since Claude Desktop 6.28899
 * stopped loading page extensions). Livery installs a small Claude Code plugin (claude-plugin/) once, and keeps
 * %APPDATA%\Livery\claude-look.json up to date; the plugin applies it in Claude's Code tab within ~2 s.
 *
 * The official backdrop allows SVG only (no images, data: or base64), so the wallpaper becomes a 48×27 colour
 * mosaic that the SVG blurs into a soft version of the picture (≈60 KB, under the 131,072-character limit).
 */
const COLS = 48;
const ROWS = 27;

function run(file, args, opts = {}) {
  return new Promise((resolve) => {
    execFile(file, args, { windowsHide: true, timeout: 120000, maxBuffer: 16 * 1024 * 1024, ...opts }, (err, stdout, stderr) =>
      resolve({ ok: !err, out: String(stdout || ''), err: String(stderr || err?.message || '') }),
    );
  });
}

const hex2 = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
const toHex = ([r, g, b]) => `#${hex2(r)}${hex2(g)}${hex2(b)}`;

const mosaicCache = new Map();

/** A blurred SVG mosaic of an image (or a video's first frame). */
export async function wallpaperSvg(file) {
  if (!file || !fs.existsSync(file)) return undefined;
  const st = fs.statSync(file);
  const key = `${file}|${st.size}|${st.mtimeMs}`;
  if (mosaicCache.has(key)) return mosaicCache.get(key);
  const ff = findFfmpegPath();
  if (!ff) return undefined;
  const res = await new Promise((resolve) => {
    execFile(ff, ['-v', 'error', '-i', file, '-frames:v', '1', '-vf', `scale=${COLS}:${ROWS}:force_original_aspect_ratio=increase:flags=area,crop=${COLS}:${ROWS}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { windowsHide: true, timeout: 30000, encoding: 'buffer', maxBuffer: 1 << 20 }, (err, out) => resolve(err ? null : out));
  });
  if (!res || res.length < COLS * ROWS * 3) return undefined;
  const rects = [];
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      const i = (y * COLS + x) * 3;
      rects.push(`<rect x="${x}" y="${y}" width="1.06" height="1.06" fill="${toHex([res[i], res[i + 1], res[i + 2]])}"/>`);
    }
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${COLS} ${ROWS}" preserveAspectRatio="xMidYMid slice"><defs><filter id="b" x="0" y="0" width="1" height="1"><feGaussianBlur stdDeviation="0.55" edgeMode="duplicate"/></filter></defs><g filter="url(#b)">${rects.join('')}</g></svg>`;
  if (mosaicCache.size > 30) mosaicCache.clear();
  mosaicCache.set(key, svg);
  return svg;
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
