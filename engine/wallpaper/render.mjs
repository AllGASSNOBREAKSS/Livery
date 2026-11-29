import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { findFfmpegPath } from './video-optimizer.mjs';

/**
 * Renders wallpapers for hosts: images are downscaled to the screen (and pre-blurred when asked),
 * videos are re-encoded to screen height, 30 fps, no audio. Results are cached by source + size and
 * everything runs in child processes so the engine never blocks.
 */
const jobs = new Map();

export function ffprobePath() {
  if (process.env.LIVERY_FFPROBE && fs.existsSync(process.env.LIVERY_FFPROBE)) return process.env.LIVERY_FFPROBE;
  const ff = findFfmpegPath();
  if (!ff) return '';
  const probe = path.join(path.dirname(ff), process.platform === 'win32' ? 'ffprobe.exe' : 'ffprobe');
  return fs.existsSync(probe) ? probe : '';
}

function run(bin, args, { timeoutMs = 180000, encoding = 'utf8' } = {}) {
  return new Promise((resolve, reject) => {
    execFile(bin, args, { windowsHide: true, timeout: timeoutMs, maxBuffer: 16 * 1024 * 1024, encoding }, (err, stdout, stderr) => {
      if (err) {
        err.stderr = String(stderr || '').slice(-600);
        reject(err);
      } else resolve(stdout);
    });
  });
}

/** { width, height, codec, duration, fps } via ffprobe. Null when unavailable. */
export async function probeMedia(filePath) {
  const bin = ffprobePath();
  if (!bin) return probeWithFfmpeg(filePath);
  try {
    const out = await run(bin, ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,codec_name,r_frame_rate:format=duration', '-of', 'json', filePath], { timeoutMs: 20000 });
    const j = JSON.parse(out);
    const s = j.streams?.[0] || {};
    const [n, d] = String(s.r_frame_rate || '0/1').split('/').map(Number);
    return { width: Number(s.width) || 0, height: Number(s.height) || 0, codec: s.codec_name || '', duration: Number(j.format?.duration) || 0, fps: d ? n / d : 0 };
  } catch {
    return null;
  }
}

/** ffprobe isn't shipped; `ffmpeg -i` prints the same stream info on stderr. */
async function probeWithFfmpeg(filePath) {
  const ff = findFfmpegPath();
  if (!ff) return null;
  const text = await new Promise((resolve) => {
    execFile(ff, ['-hide_banner', '-i', filePath], { windowsHide: true, timeout: 20000, maxBuffer: 4 * 1024 * 1024 }, (_e, _o, stderr) => resolve(String(stderr || '')));
  });
  const v = /Stream #[^\n]*Video: (\w+)[^\n]*?, (\d{2,5})x(\d{2,5})[^\n]*/.exec(text);
  if (!v) return null;
  const fps = /([\d.]+) fps/.exec(v[0]);
  const d = /Duration: (\d+):(\d+):([\d.]+)/.exec(text);
  return { width: Number(v[2]), height: Number(v[3]), codec: v[1], duration: d ? Number(d[1]) * 3600 + Number(d[2]) * 60 + Number(d[3]) : 0, fps: fps ? Number(fps[1]) : 0 };
}

function keyFor(filePath, extra) {
  const st = fs.statSync(filePath);
  return crypto.createHash('sha1').update(`${path.resolve(filePath)}|${st.size}|${Math.trunc(st.mtimeMs)}|${JSON.stringify(extra)}`).digest('hex').slice(0, 20);
}

function once(key, fn) {
  if (jobs.has(key)) return jobs.get(key);
  const p = fn().finally(() => jobs.delete(key));
  jobs.set(key, p);
  return p;
}

/**
 * Screen-sized JPEG for an image wallpaper. `blur` is the pre-blur radius in px (0 = none).
 * Returns the cached output path, or null when ffmpeg is missing or fails.
 */
export async function renderImage(src, outDir, { width = 2560, height = 1440, blur = 0 } = {}) {
  const ff = findFfmpegPath();
  if (!ff || !fs.existsSync(src)) return null;
  const key = keyFor(src, { width, height, blur, v: 2 });
  const out = path.join(outDir, `${key}.jpg`);
  if (fs.existsSync(out)) return out;
  return once(key, async () => {
    fs.mkdirSync(outDir, { recursive: true });
    const vf = [`scale=${width}:${height}:force_original_aspect_ratio=increase:flags=lanczos`, `crop=${width}:${height}`];
    if (blur > 0) vf.push(`gblur=sigma=${Math.max(1, blur / 2)}`);
    const tmp = `${out}.part.jpg`;
    try {
      await run(ff, ['-y', '-v', 'error', '-i', src, '-frames:v', '1', '-vf', vf.join(','), '-q:v', '3', tmp]);
      fs.renameSync(tmp, out);
      return out;
    } catch {
      try { fs.rmSync(tmp, { force: true }); } catch { /* ignore */ }
      return null;
    }
  });
}

/** 480 px wide JPEG thumbnail (first frame for videos). */
export async function renderThumb(src, outDir, width = 480) {
  const ff = findFfmpegPath();
  if (!ff || !fs.existsSync(src)) return null;
  const key = keyFor(src, { thumb: width });
  const out = path.join(outDir, `${key}.jpg`);
  if (fs.existsSync(out)) return out;
  return once(key, async () => {
    fs.mkdirSync(outDir, { recursive: true });
    const tmp = `${out}.part.jpg`;
    try {
      await run(ff, ['-y', '-v', 'error', '-ss', '0.5', '-i', src, '-frames:v', '1', '-vf', `scale=${width}:-2:flags=bicubic`, '-q:v', '5', tmp], { timeoutMs: 60000 });
      fs.renameSync(tmp, out);
      return out;
    } catch {
      try {
        await run(ff, ['-y', '-v', 'error', '-i', src, '-frames:v', '1', '-vf', `scale=${width}:-2:flags=bicubic`, '-q:v', '5', tmp], { timeoutMs: 60000 });
        fs.renameSync(tmp, out);
        return out;
      } catch {
        try { fs.rmSync(tmp, { force: true }); } catch { /* ignore */ }
        return null;
      }
    }
  });
}

/** True when the re-encoded copy for this source and height already exists (no work needed). */
export function videoRenderReady(src, outDir, { height = 1440 } = {}) {
  try {
    return fs.existsSync(path.join(outDir, `${keyFor(src, { height, v: 3 })}.mp4`));
  } catch {
    return false;
  }
}

/** H.264, window height, 30 fps, no audio, faststart, ≤2 min, capped bitrate. */
export async function renderVideo(src, outDir, { height = 1440 } = {}) {
  const ff = findFfmpegPath();
  if (!ff || !fs.existsSync(src)) return null;
  const key = keyFor(src, { height, v: 3 });
  const out = path.join(outDir, `${key}.mp4`);
  if (fs.existsSync(out)) return out;
  return once(key, async () => {
    fs.mkdirSync(outDir, { recursive: true });
    const tmp = `${out}.part.mp4`;
    try {
      // Any source size works: the copy is capped at 2 minutes and a bitrate that suits the window
      // height, so the blob handed to the app stays small (≈45 MB at 1080p) and decoding stays light.
      const kbps = height >= 2000 ? 8000 : height >= 1400 ? 5000 : 3000;
      await run(ff, ['-y', '-v', 'error', '-i', src, '-t', '120', '-an', '-vf', `scale=-2:'min(${height},ih)':flags=bicubic,fps=30`, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '26', '-maxrate', `${kbps}k`, '-bufsize', `${kbps * 2}k`, '-g', '60', '-threads', '2', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', tmp], { timeoutMs: 30 * 60000 });
      fs.renameSync(tmp, out);
      return out;
    } catch {
      try { fs.rmSync(tmp, { force: true }); } catch { /* ignore */ }
      return null;
    }
  });
}

const colorCache = new Map();

/** Average colour of an image or first video frame as [r,g,b]. */
export async function averageColor(src) {
  const ff = findFfmpegPath();
  if (!ff || !fs.existsSync(src)) return null;
  let key;
  try {
    key = keyFor(src, { avg: 1 });
  } catch {
    return null;
  }
  if (colorCache.has(key)) return colorCache.get(key);
  try {
    const buf = await run(ff, ['-v', 'error', '-i', src, '-frames:v', '1', '-vf', 'scale=1:1:flags=area', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { timeoutMs: 30000, encoding: 'buffer' });
    const rgb = buf.length >= 3 ? [buf[0], buf[1], buf[2]] : null;
    if (colorCache.size > 200) colorCache.clear();
    colorCache.set(key, rgb);
    return rgb;
  } catch {
    return null;
  }
}

/** Real pixel size of an image from its header (PNG, JPEG, WebP, GIF, BMP, AVIF via ffprobe). */
export function readImageSize(filePath) {
  let fd;
  try {
    fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(64 * 1024);
    const n = fs.readSync(fd, buf, 0, buf.length, 0);
    const b = buf.subarray(0, n);
    if (b.length > 24 && b.readUInt32BE(0) === 0x89504e47) return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
    if (b.length > 10 && b.toString('ascii', 0, 3) === 'GIF') return { width: b.readUInt16LE(6), height: b.readUInt16LE(8) };
    if (b.length > 26 && b.toString('ascii', 0, 2) === 'BM') return { width: b.readInt32LE(18), height: Math.abs(b.readInt32LE(22)) };
    if (b.length > 30 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') {
      const fmt = b.toString('ascii', 12, 16);
      if (fmt === 'VP8X') return { width: 1 + b.readUIntLE(24, 3), height: 1 + b.readUIntLE(27, 3) };
      if (fmt === 'VP8 ') return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff };
      if (fmt === 'VP8L') {
        const bits = b.readUInt32LE(21);
        return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
      }
    }
    if (b[0] === 0xff && b[1] === 0xd8) {
      let i = 2;
      while (i + 9 < b.length) {
        if (b[i] !== 0xff) { i++; continue; }
        const marker = b[i + 1];
        const len = b.readUInt16BE(i + 2);
        if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
          return { width: b.readUInt16BE(i + 7), height: b.readUInt16BE(i + 5) };
        }
        i += 2 + len;
      }
    }
    return null;
  } catch {
    return null;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

export const MIN_W = 1920;
export const MIN_H = 1080;

/**
 * Upload rules (v2.1): at least 1920×1080, any larger size, landscape only. No file-size limit.
 * Returns { ok, message, width, height }.
 */
export function checkWallpaperSize(width, height) {
  if (!width || !height) return { ok: false, message: 'Could not read the image size. Use PNG, JPG, WebP, AVIF, GIF, MP4, WebM, MOV or MKV.' };
  if (width < MIN_W || height < MIN_H) {
    return { ok: false, width, height, message: `Too small: ${width}×${height}. Use an image at least ${MIN_W}×${MIN_H}.` };
  }
  if (width <= height) {
    return { ok: false, width, height, message: `Wrong shape: ${width}×${height} is not landscape. Use a landscape image, for example 1920×1080 or larger.` };
  }
  return { ok: true, width, height, message: '' };
}

const gridCache = new Map();

/**
 * 32×18 sRGB luma grid of an image or a video's first frame, as base64 (576 bytes).
 * The runtime uses it to pick readable text per region.
 */
export async function lumaGrid(src) {
  const ff = findFfmpegPath();
  if (!ff || !src || !fs.existsSync(src)) return null;
  let key;
  try {
    key = keyFor(src, { grid: 1 });
  } catch {
    return null;
  }
  if (gridCache.has(key)) return gridCache.get(key);
  try {
    const buf = await run(ff, ['-v', 'error', '-i', src, '-frames:v', '1', '-vf', 'scale=32:18:flags=area,format=gray', '-f', 'rawvideo', '-'], { timeoutMs: 30000, encoding: 'buffer' });
    const out = buf.length >= 576 ? buf.subarray(0, 576).toString('base64') : null;
    if (gridCache.size > 300) gridCache.clear();
    gridCache.set(key, out);
    return out;
  } catch {
    return null;
  }
}
