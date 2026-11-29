import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { atomicWriteFile } from './config/store.mjs';
import { LiveryEngine, VERSION } from './core.mjs';
import { LiveryServer } from './server/http-server.mjs';
import { restoreLegacyStartup } from './cleanup.mjs';

/**
 * livery-engine entry. Spawned by the Tauri shell (or `npm run engine` in dev).
 *
 * stdout: one line `LIVERY_READY port=NNNN token=… media=…` once listening.
 * Env: LIVERY_TOKEN (else random), LIVERY_PARENT_PID (exit when the shell is gone),
 *      LIVERY_DATA_DIR, LIVERY_RESOURCES, LIVERY_FFMPEG, LIVERY_PORT_FROM/TO.
 */

class RollingLog {
  constructor(dir, { files = 5, maxBytes = 2 * 1024 * 1024 } = {}) {
    this.dir = dir;
    this.files = files;
    this.maxBytes = maxBytes;
    this.file = path.join(dir, 'engine.log');
    fs.mkdirSync(dir, { recursive: true });
    try {
      this.size = fs.statSync(this.file).size;
    } catch {
      this.size = 0;
    }
  }

  rotate() {
    for (let i = this.files - 1; i >= 1; i--) {
      const from = i === 1 ? this.file : path.join(this.dir, `engine.${i - 1}.log`);
      const to = path.join(this.dir, `engine.${i}.log`);
      try {
        if (fs.existsSync(from)) fs.renameSync(from, to);
      } catch {
        // Ignore
      }
    }
    this.size = 0;
  }

  write(level, args) {
    const text = args
      .map((a) => (a instanceof Error ? `${a.message}` : typeof a === 'string' ? a : JSON.stringify(a)))
      .join(' ')
      // Never log tokens.
      .replace(/(token|k|key)=([A-Za-z0-9_-]{16,})/g, '$1=***');
    const line = `${new Date().toISOString()} ${level} ${text}\n`;
    if (this.size + line.length > this.maxBytes) this.rotate();
    try {
      fs.appendFileSync(this.file, line);
      this.size += line.length;
    } catch {
      // Disk full: drop the line rather than crash.
    }
  }

  info(...a) {
    this.write('INFO', a);
  }
  warn(...a) {
    this.write('WARN', a);
  }
  error(...a) {
    this.write('ERROR', a);
  }
}

function persistentKey(file) {
  try {
    const k = fs.readFileSync(file, 'utf8').trim();
    if (/^[A-Za-z0-9_-]{24,}$/.test(k)) return k;
  } catch {
    // Create
  }
  const k = crypto.randomBytes(18).toString('base64url');
  try {
    fs.writeFileSync(file, k, { mode: 0o600 });
  } catch {
    // Ignore
  }
  return k;
}

export async function startEngine(options = {}) {
  const engine = new LiveryEngine({ dataDir: options.dataDir, resourcesDir: options.resourcesDir, log: options.log, autoAttach: options.autoAttach ?? true });
  const log = engine.log;
  await restoreLegacyStartup(engine.paths).catch((e) => log.warn('legacy startup restore:', e.message));
  const token = options.token ?? (process.env.LIVERY_TOKEN || crypto.randomBytes(24).toString('base64url'));
  const mediaKey = crypto.randomBytes(18).toString('base64url');
  const extensionKey = persistentKey(path.join(engine.paths.dataDir, 'extension.key'));
  let stopping = null;
  const server = new LiveryServer({
    engine,
    token,
    mediaKey,
    extensionKey,
    onShutdown: (opts) => stop(opts).then(() => options.exitOnShutdown !== false && process.exit(0)),
  });
  const from = Number(options.portFrom || process.env.LIVERY_PORT_FROM) || 19430;
  const to = Number(options.portTo || process.env.LIVERY_PORT_TO) || from + 9;
  const info = options.port !== undefined ? await server.listen(options.port) : await server.listenInRange(from, to);
  try {
    atomicWriteFile(engine.paths.engineInfoPath, `${JSON.stringify({ port: info.port, pid: process.pid, version: VERSION, startedAt: new Date().toISOString() }, null, 2)}\n`);
  } catch {
    // Ignore
  }
  await engine.start();
  log.info?.(`engine ${VERSION} listening on ${info.port} (pid ${process.pid}, data ${engine.paths.dataDir})`);

  async function stop({ removeInjected = false } = {}) {
    if (stopping) return stopping;
    stopping = (async () => {
      log.info?.(`engine stopping (removeInjected=${removeInjected})`);
      await engine.stop({ removeInjected });
      await server.close();
      try {
        const cur = JSON.parse(fs.readFileSync(engine.paths.engineInfoPath, 'utf8'));
        if (cur.pid === process.pid) fs.rmSync(engine.paths.engineInfoPath, { force: true });
      } catch {
        // Ignore
      }
    })();
    return stopping;
  }

  return { engine, server, port: info.port, url: info.url, token, mediaKey, extensionKey, stop };
}

function watchParent(pid, onGone) {
  if (!pid) return;
  const t = setInterval(() => {
    try {
      process.kill(pid, 0);
    } catch {
      clearInterval(t);
      onGone();
    }
  }, 5000);
  t.unref();
}

const isEntry = process.argv[1] && /(?:main\.mjs|engine\.cjs|livery-engine(?:\.exe)?)$/i.test(process.argv[1]);
const isSea = (() => {
  try {
    return Boolean(globalThis.require?.('node:sea')?.isSea?.());
  } catch {
    return false;
  }
})();

if (isEntry || isSea || process.env.LIVERY_ENGINE_MAIN === '1') {
  const dataDirArg = process.argv.find((a) => a.startsWith('--data-dir='))?.slice(11);
  const log = new RollingLog(path.join(process.env.LIVERY_DATA_DIR || dataDirArg || path.join(process.env.APPDATA || '.', 'Livery'), 'logs'));
  process.on('uncaughtException', (err) => log.error('uncaughtException', err?.stack || err));
  process.on('unhandledRejection', (err) => log.error('unhandledRejection', err?.stack || err));
  // Every exit leaves a line, and a once-a-minute heartbeat shows memory before any silent death.
  process.on('exit', (code) => log.info(`engine exit code=${code}`));
  process.once('SIGHUP', () => { log.warn('SIGHUP (console closed)'); process.exit(0); });
  setInterval(() => { const m = process.memoryUsage(); log.info(`heartbeat rss=${Math.round(m.rss / 1048576)}MB heap=${Math.round(m.heapUsed / 1048576)}MB`); }, 60000).unref();
  const cleanup = process.argv.includes('--uninstall-cleanup');
  startEngine({ dataDir: dataDirArg, log })
    .then((ctx) => {
      if (cleanup) {
        return ctx.engine.hosts.syncEndpoints([]).then(async () => {
          const { discoverAllCdpEndpoints } = await import('./cdp/transport.mjs');
          await ctx.engine.hosts.syncEndpoints(await discoverAllCdpEndpoints());
          await ctx.stop({ removeInjected: true });
          await restoreLegacyStartup(ctx.engine.paths, { uninstall: true });
          process.exit(0);
        });
      }
      process.stdout.write(`LIVERY_READY port=${ctx.port} token=${ctx.token} media=${ctx.mediaKey}\n`);
      const quit = (removeInjected) => ctx.stop({ removeInjected }).finally(() => process.exit(0));
      process.once('SIGINT', () => quit(true));
      process.once('SIGTERM', () => quit(true));
      if (process.env.LIVERY_PARENT_PID) {
        ctx.engine.on((type) => {
          if (type === 'open-studio') process.stdout.write('LIVERY_OPEN_STUDIO\n');
        });
        // Spawned by the shell: stdin closing means the shell is gone.
        process.stdin.on('end', () => quit(true));
        process.stdin.on('error', () => quit(true));
        process.stdin.resume();
        watchParent(Number(process.env.LIVERY_PARENT_PID) || 0, () => quit(true));
      }
    })
    .catch((err) => {
      log.error('failed to start', err?.stack || err);
      process.stderr.write(`LIVERY_FAILED ${err?.message || err}\n`);
      process.exit(1);
    });
}
