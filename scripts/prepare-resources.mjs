/**
 * Builds everything the engine ships with into app/src-tauri/resources/engine:
 *   runtime/livery-runtime.js   in-page runtime (esbuild IIFE)
 *   fonts/<id>.woff2            the 13 theme fonts (latin subset)
 *   builtin/<id>.jpg            the 6 built-in art pieces, rendered at 3840×2160
 * Usage: node scripts/prepare-resources.mjs [--skip-builtin]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'app', 'src-tauri', 'resources', 'engine');
const nm = path.join(root, 'ui', 'node_modules');
fs.mkdirSync(out, { recursive: true });

// 1. runtime
execFileSync(process.execPath, [path.join(root, 'runtime', 'build.mjs')], { stdio: 'inherit' });
fs.mkdirSync(path.join(out, 'runtime'), { recursive: true });
fs.copyFileSync(path.join(root, 'runtime', 'dist', 'livery-runtime.js'), path.join(out, 'runtime', 'livery-runtime.js'));

// 2. fonts
const FONT_FILES = {
  geist: '@fontsource-variable/geist/files/geist-latin-wght-normal.woff2',
  space: '@fontsource/space-grotesk/files/space-grotesk-latin-500-normal.woff2',
  outfit: '@fontsource/outfit/files/outfit-latin-400-normal.woff2',
  syne: '@fontsource/syne/files/syne-latin-600-normal.woff2',
  instrument: '@fontsource/instrument-serif/files/instrument-serif-latin-400-normal.woff2',
  playfair: '@fontsource/playfair-display/files/playfair-display-latin-600-normal.woff2',
  fraunces: '@fontsource/fraunces/files/fraunces-latin-500-normal.woff2',
  jetbrains: '@fontsource/jetbrains-mono/files/jetbrains-mono-latin-400-normal.woff2',
  plex: '@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff2',
  vt323: '@fontsource/vt323/files/vt323-latin-400-normal.woff2',
  press: '@fontsource/press-start-2p/files/press-start-2p-latin-400-normal.woff2',
  orbitron: '@fontsource/orbitron/files/orbitron-latin-600-normal.woff2',
  caveat: '@fontsource/caveat/files/caveat-latin-500-normal.woff2',
};
fs.mkdirSync(path.join(out, 'fonts'), { recursive: true });
for (const [id, rel] of Object.entries(FONT_FILES)) {
  const src = path.join(nm, rel);
  if (!fs.existsSync(src)) throw new Error(`Missing font ${src} (run npm ci in ui/)`);
  fs.copyFileSync(src, path.join(out, 'fonts', `${id}.woff2`));
}
console.log(`fonts: ${Object.keys(FONT_FILES).length}`);

// 3. built-in art
if (!process.argv.includes('--skip-builtin')) {
  const dir = path.join(out, 'builtin');
  fs.mkdirSync(dir, { recursive: true });
  const { BUILTIN } = await import(pathToFileURL(path.join(root, 'ui', 'src', 'wallart.ts')).href);
  const edge = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles, process.env.LOCALAPPDATA]
    .filter(Boolean)
    .map((d) => path.join(d, 'Microsoft', 'Edge', 'Application', 'msedge.exe'))
    .find((p) => fs.existsSync(p));
  const ffmpeg = process.env.LIVERY_FFMPEG || path.join(root, 'app', 'src-tauri', 'resources', 'engine', 'bin', 'ffmpeg.exe');
  for (const b of BUILTIN) {
    const jpg = path.join(dir, `${b.id}.jpg`);
    if (fs.existsSync(jpg) && !process.argv.includes('--force')) continue;
    if (!edge) throw new Error('Microsoft Edge is needed to render the built-in art');
    const svg = decodeURIComponent(b.src.replace(/^data:image\/svg\+xml;utf8,/, '')).replace('<svg ', '<svg width="3840" height="2160" ');
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'livery-art-'));
    const html = path.join(tmp, 'a.html');
    fs.writeFileSync(html, `<!doctype html><html><body style="margin:0;overflow:hidden;background:#000">${svg}</body></html>`);
    const png = path.join(tmp, 'a.png');
    execFileSync(edge, ['--headless=new', '--disable-gpu', '--hide-scrollbars', `--user-data-dir=${path.join(tmp, 'p')}`, '--window-size=3840,2160', '--force-device-scale-factor=1', `--screenshot=${png}`, pathToFileURL(html).href], { stdio: 'ignore', timeout: 120000 });
    if (!fs.existsSync(png)) throw new Error(`Edge did not render ${b.id}`);
    if (fs.existsSync(ffmpeg)) execFileSync(ffmpeg, ['-y', '-v', 'error', '-i', png, '-q:v', '2', jpg]);
    else fs.copyFileSync(png, jpg);
    fs.rmSync(tmp, { recursive: true, force: true });
    console.log(`builtin: ${b.id}`);
  }
}
console.log(`resources ready in ${path.relative(root, out)}`);

// Official app logos are handed to hosts as blobs, without remote requests or innerHTML.
const logos = {claude:'claude-color',chatgpt:'openai',codex:'codex-color',kimi:'kimi-color',deepseek:'deepseek-color',ollama:'ollama',antigravity:'antigravity-color','antigravity-ide':'antigravity-color',opencode:'opencode',gemini:'gemini-color',grok:'grok',cursor:'cursor',hermes:'hermesagent'};
fs.mkdirSync(path.join(out,'logos'),{recursive:true});
for(const [id,name] of Object.entries(logos)) fs.copyFileSync(path.join(nm,'@lobehub/icons-static-svg/icons',`${name}.svg`),path.join(out,'logos',`${id}.svg`));

fs.copyFileSync(path.join(root,'runtime/dist/livery-runtime.js'),path.join(root,'extension/runtime.js'));
const companion=path.join(root,'app/src-tauri/resources/companion');
fs.mkdirSync(companion,{recursive:true});
for(const f of ['manifest.json','background.js','bridge.js','runtime.js','content.js','popup.html','popup.js'])fs.copyFileSync(path.join(root,'extension',f),path.join(companion,f));
