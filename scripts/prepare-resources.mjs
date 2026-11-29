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
const logos = {claude:'claude-color',chatgpt:'openai',codex:'codex-color',deepseek:'deepseek-color',antigravity:'antigravity-color',opencode:'opencode',grok:'grok',cursor:'cursor'};
fs.mkdirSync(path.join(out,'logos'),{recursive:true});
for(const [id,name] of Object.entries(logos)) fs.copyFileSync(path.join(nm,'@lobehub/icons-static-svg/icons',`${name}.svg`),path.join(out,'logos',`${id}.svg`));

fs.copyFileSync(path.join(root,'runtime/dist/livery-runtime.js'),path.join(root,'extension/runtime.js'));
const companion=path.join(root,'app/src-tauri/resources/companion');
fs.mkdirSync(companion,{recursive:true});
for(const f of ['manifest.json','background.js','bridge.js','runtime.js','content.js','popup.html','popup.js'])fs.copyFileSync(path.join(root,'extension',f),path.join(companion,f));

// Livery's own fonts for the corner panel (Studio loads them from ui/public/fonts).
const fontSrc = path.join(root, 'ui', 'public', 'fonts');
const fontDst = path.join(out, 'fonts');
fs.mkdirSync(fontDst, { recursive: true });
for (const [re, id] of [[/coolvetica/i, 'coolvetica'], [/shadow.*dead/i, 'shadow-of-the-deads']]) {
  const f = fs.existsSync(fontSrc) && fs.readdirSync(fontSrc).find((n) => re.test(n) && /\.(otf|ttf|woff2)$/i.test(n));
  if (f) fs.copyFileSync(path.join(fontSrc, f), path.join(fontDst, `${id}${path.extname(f).toLowerCase()}`));
}

// Theme artwork (4K + thumbnails) is generated, not committed; render it when missing.
const artDir = path.join(out, 'art');
if (!fs.existsSync(artDir) || fs.readdirSync(artDir).filter((n) => n.endsWith('.jpg')).length < 20) {
  execFileSync(process.execPath, [path.join(root, 'scripts', 'render-theme-art.mjs')], { stdio: 'inherit' });
}

// Livery's Claude Code plugin (Claude Desktop's official theme route), installed by the engine on first run.
fs.cpSync(path.join(root, 'claude-plugin'), path.join(out, 'claude-plugin'), { recursive: true });
fs.cpSync(path.join(root, 'engine', 'ka2'), path.join(out, 'ka2'), { recursive: true });
