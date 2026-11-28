import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const REPO_ROOT = path.resolve(__dirname, '..', '..');

/**
 * Resolves the persistent PrismDeck data directory without mutating host app databases.
 * Priority: explicit option -> PRISMDECK_DATA_DIR -> ~/.gemini/antigravity/sidecar_data/prismdeck/data
 * (when installed as a plugin) -> <repoRoot>/.prismdeck-data.
 */
export function resolveDataDir(options = {}) {
  if (options.dataDir && typeof options.dataDir === 'string') {
    return path.resolve(options.dataDir);
  }
  if (process.env.PRISMDECK_DATA_DIR) {
    return path.resolve(process.env.PRISMDECK_DATA_DIR);
  }

  const normalizedRoot = REPO_ROOT.replace(/\\/g, '/').toLowerCase();
  if (normalizedRoot.includes('/.gemini/config/plugins/')) {
    return path.join(os.homedir(), '.gemini', 'antigravity', 'sidecar_data', 'prismdeck', 'data');
  }

  return path.join(REPO_ROOT, '.prismdeck-data');
}

/**
 * Ensures data and wallpaper vault directories exist and returns canonical file paths.
 */
export function ensureDataPaths(options = {}) {
  const dataDir = resolveDataDir(options);
  const wallpapersDir = path.join(dataDir, 'wallpapers');
  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(wallpapersDir, { recursive: true });

  return {
    dataDir,
    wallpapersDir,
    configPath: path.join(dataDir, 'config.json'),
    customCssPath: path.join(dataDir, 'custom.css'),
    vaultPath: path.join(wallpapersDir, 'vault.json'),
  };
}
