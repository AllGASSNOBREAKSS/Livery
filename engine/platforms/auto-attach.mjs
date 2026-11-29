import { execFile } from 'node:child_process';
import { getPlatformById, PLATFORM_DEFINITIONS } from './registry.mjs';

/**
 * "Always launch with Livery": whenever a supported app opens without Livery's connection, Livery
 * reopens it once with the connection, so it is themed with no clicks. Close and reopen apps as often
 * as you like; every launch is caught while Livery runs (it starts with Windows).
 *
 * Cost: one `tasklist` call every 3 s (≈20 ms CPU). Only when an app gets NEW processes does Livery
 * read that app's command lines (one PowerShell CIM query) to see whether its main window was started
 * with the connection. Apps that refuse the connection (Claude, Cursor) are never touched.
 */
const INTERVAL_MS = 3000;
const SETTLE_MS = 1200;

function run(file, args, timeout = 8000) {
  return new Promise((resolve) => {
    execFile(file, args, { windowsHide: true, timeout, maxBuffer: 8 * 1024 * 1024 }, (err, out) => resolve(err ? '' : String(out)));
  });
}

/** name(lowercase) -> Set<pid> */
async function processTable() {
  const out = await run('tasklist.exe', ['/FO', 'CSV', '/NH'], 5000);
  const table = new Map();
  for (const line of out.split(/\r?\n/)) {
    const m = /^"([^"]+)","(\d+)"/.exec(line);
    if (!m) continue;
    const name = m[1].toLowerCase();
    if (!table.has(name)) table.set(name, new Set());
    table.get(name).add(Number(m[2]));
  }
  return table;
}

/**
 * The app's real main processes: not Chromium helpers (--type=), not scripts the app runs with its
 * own exe (sidecars, MCP entries), not other tools that share the exe name (an npm CLI), and not
 * children of another main. (A packaged app started through its WindowsApps alias IS the app.)
 */
async function mainProcesses(exeName) {
  const safe = exeName.replace(/'/g, "''");
  const ps = `Get-CimInstance Win32_Process -Filter "Name='${safe}'" | ForEach-Object { "$($_.ProcessId)|$($_.ParentProcessId)|$($_.CommandLine)" }`;
  const out = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], 10000);
  const all = out.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => {
    const [pid, parent, ...rest] = l.split('|');
    return { pid: Number(pid), parent: Number(parent), cmd: rest.join('|') };
  }).filter((p) => p.cmd);
  const pids = new Set(all.map((p) => p.pid));
  return all
    .filter((p) => !/\s--type=/.test(p.cmd))
    .filter((p) => !/\\npm\\node_modules\\|--import=|\.c?js["\s]|mcp_entry|\s(serve|--service)\b/i.test(p.cmd))
    .filter((p) => !pids.has(p.parent))
    .map((p) => ({ ...p, flagged: /--remote-debugging-port=/.test(p.cmd) }));
}

export class AutoAttach {
  /**
   * @param {object} o
   * @param {() => object} o.config
   * @param {(id: string) => Promise<object>} o.relaunch  reopens the app with Livery's connection
   * @param {() => Promise<Map<string, number[]>>} o.ports  CDP ports currently open, by platform
   * @param {(msg: string) => void} [o.notice]
   * @param {object} [o.log]
   */
  constructor(o) {
    this.o = o;
    this.known = new Map(); // platformId -> Set<pid> already checked
    this.pending = new Map(); // platformId -> ms when new pids were first seen
    this.busyUntil = new Map(); // platformId -> ms (a relaunch is in progress)
    this.failures = new Map();
    this.suspect = new Map(); // platformId -> ms it first looked unconnected
    this.timer = null;
    this.busy = false;
    this.firstTick = true;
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
      const table = await processTable();
      const now = Date.now();
      for (const def of PLATFORM_DEFINITIONS) {
        if (def.blocksRemoteDebugFlag || def.transport === 'browser-extension' || def.id === 'codex') continue;
        const id = def.id;
        const exes = (def.processNames || []).filter((n) => /\.exe$/i.test(n));
        const pids = new Set(exes.flatMap((n) => [...(table.get(n.toLowerCase()) || [])]));
        // Fully closed: forget past attempts, so the next time it opens it is attached again.
        // (Not during Livery's own reopen, which closes every copy for a moment.)
        if (!pids.size) { this.known.delete(id); this.pending.delete(id); this.suspect.delete(id); if ((this.busyUntil.get(id) || 0) < now) { this.failures.delete(id); this.busyUntil.delete(id); } continue; }
        if (cfg.perApp?.[id]?.enabled === false) continue;
        if ((this.busyUntil.get(id) || 0) > now) continue;
        const known = this.known.get(id) || new Set();
        const fresh = [...pids].some((p) => !known.has(p));
        if (!fresh) continue;
        // Apps already open when Livery starts: only when the user allows it.
        if (this.firstTick && cfg.settings?.autoAttachRunning === false) { this.known.set(id, pids); continue; }
        // Let a just-launched app create its main process first.
        if (!this.firstTick) {
          if (!this.pending.has(id)) { this.pending.set(id, now); continue; }
          if (now - this.pending.get(id) < SETTLE_MS) continue;
        }
        this.pending.delete(id);
        this.known.set(id, pids);
        const portMap = await this.o.ports().catch(() => new Map());
        const ports = [...(portMap.get(id) || []), ...(id === 'chatgpt' ? portMap.get('codex') || [] : [])];
        const mains = (await Promise.all(exes.map((n) => mainProcesses(n)))).flat();
        // Opened the normal way = no main carries the connection AND nothing answers on its port.
        // Anything else (still starting, a launcher hand-off, a helper copy) is left alone.
        const connected = !mains.length || mains.some((m) => m.flagged) || ports.length > 0;
        if (connected) { this.failures.delete(id); this.suspect.delete(id); if (ports.length) this.o.connected?.(id); continue; }
        // Apps that are still starting (connection not answering yet) look unconnected for a moment:
        // act only if it still looks that way on a second check at least 8 s later.
        if (!this.suspect.has(id)) { this.suspect.set(id, now); this.known.delete(id); continue; }
        if (now - this.suspect.get(id) < 8000) { this.known.delete(id); continue; }
        this.suspect.delete(id);
        // A window opened without the connection: reopen the app once with it.
        const fails = this.failures.get(id) || 0;
        if (fails >= 3) continue; // this run of the app keeps refusing; tried again once it is closed and reopened
        this.failures.set(id, fails + 1);
        this.busyUntil.set(id, now + 30000);
        const res = await this.o.relaunch(id).catch((e) => ({ ok: false, error: e.message }));
        const name = getPlatformById(id)?.name || id;
        this.o.log?.info?.(`auto-attach ${id}: ${res?.ok ? 'reopened with Livery' : `failed: ${res?.error}`}`);
        this.o.notice?.(res?.ok ? `${name} opened with Livery` : `Livery couldn't connect to ${name}: ${res?.error || 'unknown error'}`);
        this.known.delete(id); // re-check the new processes after the reopen
        this.o.connected?.(id);
      }
    } finally {
      this.firstTick = false;
      this.busy = false;
    }
  }
}
export { mainProcesses };
