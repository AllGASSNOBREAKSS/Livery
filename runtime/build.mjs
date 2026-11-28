import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(here, 'dist');
fs.mkdirSync(outDir, { recursive: true });

// The version is a hash of the sources, so any change re-injects.
const files = [];
const walk = (d) => { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); fs.statSync(p).isDirectory() ? walk(p) : files.push(p); } };
walk(path.join(here, 'src'));
walk(path.join(here, '..', 'shared'));
const h = crypto.createHash('sha256');
for (const f of files.sort()) h.update(fs.readFileSync(f));
const version = h.digest('hex').slice(0, 12);

const res = await build({
  entryPoints: [path.join(here, 'src', 'index.ts')],
  bundle: true,
  format: 'iife',
  target: 'chrome110',
  minify: !process.argv.includes('--dev'),
  legalComments: 'none',
  outfile: path.join(outDir, 'livery-runtime.js'),
  define: { __RUNTIME_VERSION__: JSON.stringify(version), 'process.env.NODE_ENV': '"production"' },
  jsx: 'automatic',
  jsxImportSource: 'preact',
  loader: { '.svg': 'text', '.css': 'text' },
  metafile: true,
  logLevel: 'warning',
});
const out = fs.readFileSync(path.join(outDir, 'livery-runtime.js'));
const gz = (await import('node:zlib')).gzipSync(out).length;
console.log(`livery-runtime.js ${(out.length / 1024).toFixed(1)} KB, ${(gz / 1024).toFixed(1)} KB gzipped, v${version}`);
if (gz > 140 * 1024) { console.error('Runtime exceeds the 140 KB gzipped budget'); process.exit(1); }
void res;
