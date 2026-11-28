/**
 * Bundles the engine into one CommonJS file and stages the sidecar:
 *   app/src-tauri/resources/engine/engine.cjs
 *   app/src-tauri/binaries/livery-engine-x86_64-pc-windows-msvc.exe  (official node.exe, renamed)
 * Node SEA was evaluated; a renamed node.exe + engine.cjs is simpler to update and sign, and the
 * process still shows up as "livery-engine" in Task Manager.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const res = path.join(root, 'app', 'src-tauri', 'resources', 'engine');
const bins = path.join(root, 'app', 'src-tauri', 'binaries');
fs.mkdirSync(res, { recursive: true });
fs.mkdirSync(bins, { recursive: true });

await build({
  entryPoints: [path.join(root, 'engine', 'main.mjs')],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  outfile: path.join(res, 'engine.cjs'),
  banner: { js: "const __livery_import_meta_url = require('node:url').pathToFileURL(__filename).href;" },
  define: { 'import.meta.url': '__livery_import_meta_url' },
  legalComments: 'none',
  minify: false,
  logLevel: 'warning',
});
console.log(`engine.cjs ${(fs.statSync(path.join(res, 'engine.cjs')).size / 1024).toFixed(0)} KB`);

const node = process.env.LIVERY_NODE_EXE || process.execPath;
const major = Number(process.versions.node.split('.')[0]);
if (major < 22) throw new Error(`Node ${process.versions.node} is too old to ship; use 22 LTS or newer`);
const dest = path.join(bins, 'livery-engine-x86_64-pc-windows-msvc.exe');
fs.copyFileSync(node, dest);
console.log(`sidecar: node ${process.versions.node} -> ${path.relative(root, dest)} (${(fs.statSync(dest).size / 1048576).toFixed(0)} MB)`);
