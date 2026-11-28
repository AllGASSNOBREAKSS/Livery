import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ensureDaemonRunning, enableAutostart } from '../src/autostart/windows-autostart.mjs';
import { ConfigStore } from '../src/config/store.mjs';
import { buildNativeStudioBinary, createDesktopShortcuts } from '../src/desktop/native-app.mjs';
import { detectAllPlatforms } from '../src/platforms/detector.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const INSTALL_ITEMS = [
  'plugin.json',
  'hooks.json',
  'package.json',
  'README.md',
  'INSTALL_AGENT.md',
  'assets',
  'sidecars',
  'src',
  'studio',
  'cli',
  'extension',
];

function copyRecursive(src, dest) {
  const st = fs.statSync(src);
  if (st.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    for (const ent of fs.readdirSync(src)) {
      copyRecursive(path.join(src, ent), path.join(dest, ent));
    }
  } else {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
  }
}

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const noAutostart = args.includes('--no-autostart');
const noShortcuts = args.includes('--no-shortcuts');

const targetDir = path.join(os.homedir(), '.gemini', 'config', 'plugins', 'prismdeck');
if (!dryRun) {
  fs.mkdirSync(targetDir, { recursive: true });
  for (const item of INSTALL_ITEMS) {
    const src = path.join(REPO_ROOT, item);
    if (!fs.existsSync(src)) continue;
    const dest = path.join(targetDir, item);
    fs.rmSync(dest, { recursive: true, force: true });
    copyRecursive(src, dest);
  }
}

const store = new ConfigStore();
store.load();
let desktop = null;
let shortcuts = null;
let autostart = null;
if (!dryRun && process.platform === 'win32') {
  try {
    desktop = buildNativeStudioBinary();
  } catch (e) {
    desktop = { ok: false, error: e.message };
  }
  if (!noShortcuts) {
    shortcuts = await createDesktopShortcuts().catch((e) => ({ ok: false, error: e.message }));
  }
  if (!noAutostart) {
    autostart = await enableAutostart().catch((e) => ({ ok: false, error: e.message }));
  }
  await ensureDaemonRunning({ port: store.get().ui.studioPort }).catch(() => {});
}

const platforms = await detectAllPlatforms();
console.log(
  JSON.stringify(
    {
      ok: true,
      dryRun,
      pluginDir: targetDir,
      desktop,
      shortcuts,
      autostart,
      platforms,
    },
    null,
    2
  )
);
