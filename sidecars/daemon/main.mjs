import fs from 'node:fs';
import {
  acquireDaemonLock,
  checkDaemonHealth,
  checkExistingInstance,
  triggerDaemonBurst,
} from '../../src/autostart/windows-autostart.mjs';
import { PrismInjector } from '../../src/cdp/injector.mjs';
import {
  discoverAllCdpEndpoints,
  watchAllDevToolsActivePorts,
  watchCdpTargets,
} from '../../src/cdp/transport.mjs';
import { ConfigStore } from '../../src/config/store.mjs';
import { launchNativeDesktopStudio } from '../../src/desktop/native-app.mjs';
import { PrismServer } from '../../src/server/http-server.mjs';
import { createWorkshopWatcher, WallpaperVault } from '../../src/wallpaper/vault.mjs';

const BURST_INTERVAL_MS = 65;
const BURST_DURATION_MS = 5000;
const RECONCILE_IDLE_MS = 3000;
const RECONCILE_STEADY_MS = 10000;

export function parseCliArgs(argv = process.argv.slice(2)) {
  const args = { port: null, cdpPort: null, dataDir: null, open: false, watch: false };
  for (let i = 0; i < argv.length; i++) {
    const cur = argv[i];
    if (cur === '--port' && argv[i + 1]) args.port = Number(argv[++i]);
    else if (cur.startsWith('--port=')) args.port = Number(cur.slice(7));
    else if (cur === '--cdp-port' && argv[i + 1]) args.cdpPort = Number(argv[++i]);
    else if (cur.startsWith('--cdp-port=')) args.cdpPort = Number(cur.slice(11));
    else if (cur === '--data-dir' && argv[i + 1]) args.dataDir = argv[++i];
    else if (cur.startsWith('--data-dir=')) args.dataDir = cur.slice(11);
    else if (cur === '--open') args.open = true;
    else if (cur === '--watch') args.watch = true;
  }
  return args;
}

export async function startPrismDaemon(options = {}) {
  const store = new ConfigStore({ dataDir: options.dataDir });
  store.load();

  const targetPort = options.port ?? store.get().ui.studioPort;
  const singleInstance = options.singleInstance !== false;

  if (singleInstance && Number(targetPort) > 0) {
    const existing = await checkExistingInstance({
      dataDir: store.paths.dataDir,
      port: targetPort,
      timeoutMs: 450,
    });
    if (existing.running) {
      const studioUrl = existing.studioUrl || `http://127.0.0.1:${existing.port || targetPort}`;
      await triggerDaemonBurst(studioUrl, { durationMs: 5000, reason: 'single-instance-wake' });
      return {
        alreadyRunning: true,
        existing,
        store,
        listenInfo: { port: existing.port || targetPort, url: studioUrl },
        stop: async () => {},
      };
    }
  }

  const vault = new WallpaperVault(store.paths.wallpapersDir);
  vault.load();

  const injector =
    options.injector ||
    new PrismInjector({
      wallpapersDir: vault.wallpapersDir,
      persistSwarmGuards: true,
    });

  let stopRequested = false;
  let burstUntilMs = 0;
  let cdpTimer = null;
  let reconcileInFlight = false;
  let portWatcher = null;
  let workshopWatcher = null;
  const targetWatchers = new Map();

  let stopFn = async () => {};

  const server = new PrismServer({
    store,
    vault,
    injector,
    defaultSteamRoots: options.defaultSteamRoots || null,
    autostartOptions: options.autostartOptions || {},
    onTriggerCdpBurst: (opts) => {
      const ms = Math.max(1000, Math.min(15000, Number(opts?.durationMs) || BURST_DURATION_MS));
      burstUntilMs = Math.max(burstUntilMs, Date.now() + ms);
      scheduleTick(10);
    },
    onOpenStudio: async (studioUrl) => {
      return launchNativeDesktopStudio({ studioUrl, dataDir: store.paths.dataDir });
    },
    onShutdown: async ({ removeInjected } = {}) => {
      await stopFn({ removeInjected });
      if (options.exitProcessOnShutdown !== false) {
        process.exit(0);
      }
    },
  });

  let listenInfo;
  try {
    listenInfo = await server.listen(targetPort);
  } catch (err) {
    if (singleInstance && err?.code === 'EADDRINUSE' && Number(targetPort) > 0) {
      const health = await checkDaemonHealth(targetPort, { timeoutMs: 500 });
      if (health.healthy) {
        return {
          alreadyRunning: true,
          listenInfo: { port: health.port, url: health.studioUrl },
          store,
          stop: async () => {},
        };
      }
    }
    throw err;
  }

  const releaseLock = acquireDaemonLock({
    dataDir: store.paths.dataDir,
    port: listenInfo.port,
    studioUrl: listenInfo.url,
  });
  process.once('exit', () => releaseLock());

  const fileWatchers = [];
  let fsTimer = null;
  const onDiskChange = () => {
    if (stopRequested) return;
    clearTimeout(fsTimer);
    fsTimer = setTimeout(async () => {
      if (stopRequested) return;
      try {
        store.load();
        server.warmActiveMediaCache();
        await reconcileNow(false);
        server.broadcast('config-updated');
      } catch {
        // Ignore transient write lock
      }
    }, 180);
    fsTimer.unref?.();
  };
  for (const fp of [store.paths.configPath, store.paths.customCssPath]) {
    try {
      const w = fs.watch(fp, { persistent: false }, onDiskChange);
      w.on('error', () => {});
      fileWatchers.push(w);
    } catch {
      // Ignore
    }
  }

  async function ensureTargetWatcher(ep) {
    if (targetWatchers.has(ep.port)) return;
    const w = await watchCdpTargets(
      ep.port,
      () => {
        if (stopRequested) return;
        burstUntilMs = Math.max(burstUntilMs, Date.now() + 2500);
        scheduleTick(25);
      },
      {
        platformId: ep.platformId,
        onDisconnect: () => targetWatchers.delete(ep.port),
      }
    ).catch(() => null);
    if (w?.connected) targetWatchers.set(ep.port, w);
  }

  async function reconcileNow(reconcileOnly = true) {
    if (stopRequested || reconcileInFlight) return;
    reconcileInFlight = true;
    try {
      const endpoints = await discoverAllCdpEndpoints({ port: options.cdpPort || undefined });
      for (const ep of endpoints) {
        await ensureTargetWatcher(ep);
      }
      const payload = server.buildRuntimePayload();
      await injector.syncAllEndpoints(endpoints, payload, {
        wallpapersDir: vault.wallpapersDir,
        reconcileOnly,
      });
    } catch {
      // Non-fatal
    } finally {
      reconcileInFlight = false;
    }
  }

  function scheduleTick(delayMs) {
    if (stopRequested) return;
    clearTimeout(cdpTimer);
    cdpTimer = setTimeout(async () => {
      if (stopRequested) return;
      await reconcileNow(true);
      const inBurst = Date.now() < burstUntilMs;
      const connected = injector.getStatus().connected;
      scheduleTick(inBurst ? BURST_INTERVAL_MS : connected ? RECONCILE_STEADY_MS : RECONCILE_IDLE_MS);
    }, delayMs);
    cdpTimer.unref?.();
  }

  portWatcher = watchAllDevToolsActivePorts(() => {
    burstUntilMs = Math.max(burstUntilMs, Date.now() + BURST_DURATION_MS);
    scheduleTick(15);
  });

  setImmediate(() => {
    if (stopRequested) return;
    try {
      const scan = server.scanWeLibrary({ force: true });
      if (store.get().wallpaperEngine.watchWorkshop && scan.workshopDirs.length > 0) {
        workshopWatcher = createWorkshopWatcher(scan.workshopDirs, () => {
          if (stopRequested) return;
          server.scanWeLibrary({ force: true });
          server.broadcast('we-updated');
        });
      }
    } catch {
      // Non-fatal
    }
  }).unref?.();

  burstUntilMs = Date.now() + 2000;
  scheduleTick(10);

  stopFn = async ({ removeInjected = false } = {}) => {
    if (stopRequested) return;
    stopRequested = true;
    clearTimeout(cdpTimer);
    clearTimeout(fsTimer);
    portWatcher?.close?.();
    workshopWatcher?.close?.();
    for (const w of fileWatchers) {
      try {
        w.close();
      } catch {
        // Ignore
      }
    }
    for (const w of targetWatchers.values()) {
      try {
        w.close();
      } catch {
        // Ignore
      }
    }
    targetWatchers.clear();
    if (removeInjected) {
      await injector.removeFromAllEndpoints().catch(() => {});
    } else {
      injector.closeAllSessions();
    }
    await server.close();
    releaseLock();
  };

  return {
    alreadyRunning: false,
    store,
    vault,
    injector,
    server,
    listenInfo,
    stop: stopFn,
  };
}

const isDirectEntry =
  process.argv[1] &&
  import.meta.url.toLowerCase().endsWith(process.argv[1].replace(/\\/g, '/').toLowerCase());

if (isDirectEntry) {
  const args = parseCliArgs();
  startPrismDaemon({ port: args.port, cdpPort: args.cdpPort, dataDir: args.dataDir })
    .then((d) => {
      console.log(`[PrismDeck Daemon] Listening at ${d.listenInfo.url}`);
      const shutdown = async () => {
        await d.stop();
        process.exit(0);
      };
      process.once('SIGINT', shutdown);
      process.once('SIGTERM', shutdown);
    })
    .catch((err) => {
      console.error(`[PrismDeck Daemon] Failed to start: ${err.message}`);
      process.exit(1);
    });
}
