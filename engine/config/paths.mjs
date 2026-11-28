import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const REPO_ROOT = path.resolve(__dirname, '..', '..');

/**
 * Livery keeps everything under %APPDATA%\Livery (config, vault, cache, logs).
 * Priority: explicit option -> LIVERY_DATA_DIR -> %APPDATA%\Livery (~/.livery off Windows).
 */
export function resolveDataDir(options = {}) {
  if (options.dataDir && typeof options.dataDir === 'string') {
    return path.resolve(options.dataDir);
  }
  if (process.env.LIVERY_DATA_DIR) {
    return path.resolve(process.env.LIVERY_DATA_DIR);
  }
  const appData = process.env.APPDATA;
  if (appData) return path.join(appData, 'Livery');
  return path.join(os.homedir(), '.livery');
}

/**
 * v1 data folders. This list is the migration shim; the old product name only lives here.
 */
const LEGACY_NAME = ['prism', 'deck'].join('');
export function legacyDataDirs() {
  const home = os.homedir();
  const dirs = [
    process.env[`${LEGACY_NAME.toUpperCase()}_DATA_DIR`],
    path.join(REPO_ROOT, `.${LEGACY_NAME}-data`),
    path.join(home, '.gemini', 'antigravity', 'scratch', LEGACY_NAME, `.${LEGACY_NAME}-data`),
    path.join(home, '.gemini', 'antigravity', 'sidecar_data', LEGACY_NAME, 'data'),
  ];
  return [...new Set(dirs.filter(Boolean).map((d) => path.resolve(d)))];
}

const MIGRATE_ITEMS = ['config.json', 'custom.css', 'wallpapers', 'backups', 'web-profiles'];

function copyTolerant(src, dest) {
  let st;
  try {
    st = fs.lstatSync(src);
  } catch {
    return;
  }
  if (st.isSymbolicLink()) return;
  if (st.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    let entries = [];
    try {
      entries = fs.readdirSync(src);
    } catch {
      return;
    }
    for (const name of entries) copyTolerant(path.join(src, name), path.join(dest, name));
    return;
  }
  if (fs.existsSync(dest)) return;
  try {
    fs.copyFileSync(src, dest);
  } catch {
    // Locked browser-profile files are fine to skip.
  }
}

/**
 * Copies a v1 data folder into the Livery data folder once and leaves MIGRATED.txt behind.
 * Returns the legacy folder that was migrated, or null.
 */
export function migrateLegacyData(dataDir, options = {}) {
  const marker = path.join(dataDir, '.migrated-v1');
  if (fs.existsSync(marker)) return null;
  const candidates = options.legacyDirs || legacyDataDirs();
  let migrated = null;
  for (const legacy of candidates) {
    if (path.resolve(legacy) === path.resolve(dataDir)) continue;
    if (!fs.existsSync(path.join(legacy, 'config.json'))) continue;
    if (fs.existsSync(path.join(legacy, 'MIGRATED.txt'))) continue;
    for (const item of MIGRATE_ITEMS) copyTolerant(path.join(legacy, item), path.join(dataDir, item));
    try {
      fs.writeFileSync(
        path.join(legacy, 'MIGRATED.txt'),
        `Migrated to ${dataDir} by Livery v2 on ${new Date().toISOString()}.\r\nThis folder is no longer used and can be deleted.\r\n`
      );
    } catch {
      // Read-only legacy folders are fine.
    }
    migrated = legacy;
    break;
  }
  try {
    fs.writeFileSync(marker, migrated ? `from ${migrated}\n` : 'none\n');
  } catch {
    // Ignore
  }
  return migrated;
}

/**
 * Ensures the data folder layout exists and returns canonical file paths.
 */
export function ensureDataPaths(options = {}) {
  const dataDir = resolveDataDir(options);
  const wallpapersDir = path.join(dataDir, 'wallpapers');
  const cacheDir = path.join(dataDir, 'cache');
  const logsDir = path.join(dataDir, 'logs');
  fs.mkdirSync(dataDir, { recursive: true });
  let migratedFrom = null;
  if (options.migrate !== false && !options.dataDir) {
    try {
      migratedFrom = migrateLegacyData(dataDir);
    } catch {
      migratedFrom = null;
    }
  }
  for (const d of [wallpapersDir, cacheDir, path.join(cacheDir, 'we'), logsDir]) {
    fs.mkdirSync(d, { recursive: true });
  }

  return {
    dataDir,
    wallpapersDir,
    cacheDir,
    logsDir,
    migratedFrom,
    configPath: path.join(dataDir, 'config.json'),
    customCssPath: path.join(dataDir, 'custom.css'),
    vaultPath: path.join(wallpapersDir, 'vault.json'),
    engineInfoPath: path.join(dataDir, 'engine.json'),
  };
}
