import fs from 'node:fs';
import path from 'node:path';
import { disableAutostart } from './autostart/windows-autostart.mjs';
import { legacyDataDirs } from './config/paths.mjs';

/** Restore only shortcuts recorded in v1's backup; never touch host app files. */
export async function restoreLegacyStartup(paths, { uninstall = false } = {}) {
  const marker = path.join(paths.dataDir, '.startup-v2');
  if (!uninstall && fs.existsSync(marker)) return;
  for (const dataDir of [...new Set([paths.dataDir, ...legacyDataDirs()])]) {
    if (!fs.existsSync(path.join(dataDir, 'backups', 'autostart-shortcuts.json'))) continue;
    await disableAutostart({ dataDir });
  }
  if (uninstall) await disableAutostart({ dataDir: paths.dataDir });
  fs.writeFileSync(marker, new Date().toISOString());
}
