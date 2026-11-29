import { execFile } from 'node:child_process';
import { getPlatformById, PLATFORM_DEFINITIONS } from './registry.mjs';

/**
 * Auto-attach: when a supported app opens without Livery's connection, Livery reopens it once with
 * the connection so it is themed with no clicks. Event-light: one `tasklist` call every few seconds
 * (≈20 ms of CPU), no polling of the apps themselves.
 *
 * - An app that just started (first seen by the watcher, or running < 30 s) is reopened at once,
 *   before the user has typed anything.
 * - Apps already open when Livery starts are reopened only when `settings.autoAttachRunning` is on.
 * - Apps that reject the connection (Claude, Cursor) are never touched.
 * - After a reopen, the same app is not retried for 10 minutes (no loops).
 */
const INTERVAL_MS = 4000;
const COOLDOWN_MS = 10 * 60 * 1000;

function tasklist() {
  return new Promise((resolve) => {
    execFile('tasklist.exe', ['/FO', 'CSV', '/NH'], { windowsHide: true, timeout: 5000, maxBuffer: 4 * 1024 * 1024 }, (err, out) => {
      if (err) return resolve(new Set());
      const names = new Set();
      for (const line of String(out).split(/\r?\n/)) {
        const m = /^"([^"]+)"/.exec(line);
        if (m) names.add(m[1].toLowerCase());
      }
      resolve(names);
    });
  });
}

export class AutoAttach {
  /**
   * @param {object} o
   * @param {() => object} o.config            current config
   * @param {() => Set<string>} o.attached      platform ids that already have a themed host
   * @param {(id: string) => Promise<object>} o.relaunch  reopens the app with Livery's connection
   * @param {() => Promise<Set<string>>} o.endpoints  platform ids that already expose a CDP endpoint
   * @param {(msg: string) => void} [o.notice]
   */
  constructor(o) {
    this.o = o;
    this.seen = new Map(); // platformId -> first seen ms
    this.cooldown = new Map();
    this.timer = null;
    this.firstTick = true;
    this.busy = false;
  }

  start() {
    if (process.platform !== 'win32' || this.timer) return;
    this.timer = setInterval(() => void this.tick(), INTERVAL_MS);
    this.timer.unref?.();
    void this.tick();
  }

  stop() {
    clearInterval(this.timer);
    this.timer = null;
  }

  async tick() {
    if (this.busy) return;
    this.busy = true;
    try {
      const cfg = this.o.config();
      if (cfg.enabled === false || cfg.settings?.autoAttach === false) return;
      const running = await tasklist();
      const attached = this.o.attached();
      let endpoints = null;
      const now = Date.now();
      for (const def of PLATFORM_DEFINITIONS) {
        if (def.blocksRemoteDebugFlag || def.transport === 'browser-extension') continue;
        const id = def.id;
        if (id === 'codex') continue; // Codex and ChatGPT are the same desktop package
        const isRunning = (def.processNames || []).some((n) => running.has(n.toLowerCase()));
        if (!isRunning) { this.seen.delete(id); continue; }
        if (attached.has(id) || (id === 'chatgpt' && attached.has('codex'))) { this.seen.set(id, this.seen.get(id) ?? 0); continue; }
        if (cfg.perApp?.[id]?.enabled === false) continue;
        if ((this.cooldown.get(id) || 0) > now) continue;
        const first = !this.seen.has(id);
        if (first) this.seen.set(id, now);
        // Running at Livery start: only when the user allowed reopening open apps.
        if (this.firstTick && first && cfg.settings?.autoAttachRunning === false) continue;
        // Give the app's own window a moment to open, then reopen it once with the connection.
        if (now - (this.seen.get(id) || now) < 1500 && !this.firstTick) continue;
        // Already reachable (Livery opened it, or it is attaching right now): nothing to do.
        endpoints ||= await this.o.endpoints().catch(() => new Set());
        if (endpoints.has(id) || (id === 'chatgpt' && endpoints.has('codex'))) continue;
        this.cooldown.set(id, now + COOLDOWN_MS);
        const res = await this.o.relaunch(id).catch((e) => ({ ok: false, error: e.message }));
        this.o.notice?.(res?.ok ? `Livery themed ${getPlatformById(id)?.name || id} as it opened` : `Livery couldn't connect to ${getPlatformById(id)?.name || id}: ${res?.error || 'unknown error'}`);
      }
    } finally {
      this.firstTick = false;
      this.busy = false;
    }
  }
}
