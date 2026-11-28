/**
 * Fetches the pinned ffmpeg build (Gyan "essentials", 9.1), checks its SHA256 and extracts only
 * ffmpeg.exe into app/src-tauri/resources/engine/bin. ffprobe is not shipped: the engine probes
 * media through ffmpeg itself.
 */
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const VERSION = '9.1';
const URL = `https://github.com/GyanD/codexffmpeg/releases/download/${VERSION}/ffmpeg-${VERSION}-essentials_build.zip`;
const SHA256 = 'b9bbbb3acece000cbeec994f856649354e52c773807841e78908374b24d658fd';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cache = path.join(root, '.cache');
const zip = path.join(cache, `ffmpeg-${VERSION}-essentials_build.zip`);
const binDir = path.join(root, 'app', 'src-tauri', 'resources', 'engine', 'bin');
const out = path.join(binDir, 'ffmpeg.exe');

const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');

fs.mkdirSync(cache, { recursive: true });
if (!fs.existsSync(zip) || sha(zip) !== SHA256) {
  console.log(`downloading ${URL}`);
  const res = await fetch(URL, { redirect: 'follow' });
  if (!res.ok) throw new Error(`download failed: ${res.status}`);
  fs.writeFileSync(zip, Buffer.from(await res.arrayBuffer()));
}
const got = sha(zip);
if (got !== SHA256) throw new Error(`ffmpeg SHA256 mismatch: ${got}`);
fs.mkdirSync(binDir, { recursive: true });
const tmp = fs.mkdtempSync(path.join(cache, 'ff-'));
execFileSync(process.platform === 'win32' ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe') : 'tar', ['-xf', zip, '-C', tmp, `ffmpeg-${VERSION}-essentials_build/bin/ffmpeg.exe`]);
fs.copyFileSync(path.join(tmp, `ffmpeg-${VERSION}-essentials_build`, 'bin', 'ffmpeg.exe'), out);
fs.rmSync(tmp, { recursive: true, force: true });
console.log(`ffmpeg ${VERSION} -> ${path.relative(root, out)} (${(fs.statSync(out).size / 1048576).toFixed(0)} MB)`);
