import { LiveryInjector } from '../cdp/injector.mjs';
import { discoverAllCdpEndpoints } from '../cdp/transport.mjs';
import { ConfigStore } from '../config/store.mjs';
import { compileSwarmCss, compileThemeCss } from '../themes/compiler.mjs';
import { listPresets } from '../themes/presets.mjs';
import { resolveDesktopWallpaper, toPublicDesktopWallpaperMeta } from '../wallpaper/desktop-wallpaper.mjs';
import { WallpaperVault } from '../wallpaper/vault.mjs';

const store = new ConfigStore();
store.load();
const vault = new WallpaperVault(store.paths.wallpapersDir);
vault.load();

const config = store.get();
const customCss = store.getCustomCss();
const payload = {
  config,
  customCss,
  compiledCss: compileThemeCss(config, customCss),
  compiledSwarmCss: compileSwarmCss(config),
  vault: vault.list(),
  presets: listPresets(config.ui.language),
  desktopWallpaper: toPublicDesktopWallpaperMeta(resolveDesktopWallpaper()),
  studioUrl: `http://127.0.0.1:${config.ui.studioPort}`,
};

const injector = new LiveryInjector({ wallpapersDir: vault.wallpapersDir, persistSwarmGuards: true });
const endpoints = await discoverAllCdpEndpoints();
const status = await injector.syncAllEndpoints(endpoints, payload, { wallpapersDir: vault.wallpapersDir });
console.log(JSON.stringify(status, null, 2));
if (!process.argv.includes('--watch')) {
  injector.closeAllSessions();
}
