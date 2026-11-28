import { checkDaemonHealth, shutdownDaemon } from '../src/autostart/windows-autostart.mjs';
import { ConfigStore } from '../src/config/store.mjs';
import {
  buildNativeStudioBinary,
  createDesktopShortcuts,
  getDesktopStatus,
  launchNativeDesktopStudio,
} from '../src/desktop/native-app.mjs';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const args = process.argv.slice(2);

if (args.includes('--status')) {
  console.log(JSON.stringify(getDesktopStatus(), null, 2));
  process.exit(0);
}
if (args.includes('--build-only')) {
  const out = buildNativeStudioBinary({ force: args.includes('--force') });
  console.log(JSON.stringify({ ok: true, ...out }, null, 2));
  process.exit(0);
}
if (args.includes('--shortcut')) {
  const sc = await createDesktopShortcuts({ includeDesktop: !args.includes('--no-desktop-shortcut') });
  console.log(JSON.stringify(sc, null, 2));
  process.exit(0);
}
if (args.includes('--shutdown')) {
  const res = await shutdownDaemon(19430);
  console.log(JSON.stringify(res));
  process.exit(0);
}

const store = new ConfigStore();
store.load();
const port = store.get().ui.studioPort || 19430;
const health = await checkDaemonHealth(port, { timeoutMs: 350 });
if (!health.healthy) {
  const child = spawn(process.execPath, [path.join(REPO_ROOT, 'cli', 'studio.mjs'), '--port', String(port)], {
    cwd: REPO_ROOT,
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  });
  child.unref?.();
  for (let i = 0; i < 30; i++) {
    await new Promise((r) => setTimeout(r, 140));
    if ((await checkDaemonHealth(port, { timeoutMs: 300 })).healthy) break;
  }
}

const launched = await launchNativeDesktopStudio({ studioUrl: `http://127.0.0.1:${port}`, dataDir: store.paths.dataDir });
console.log(JSON.stringify(launched, null, 2));
