import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { resolveDataDir } from '../config/paths.mjs';
import { buildPlatformDefinitions, identifyPlatformForTarget } from '../platforms/registry.mjs';

export const ALLOWED_CDP_METHODS = new Set([
  'Page.addScriptToEvaluateOnNewDocument',
  'Page.removeScriptToEvaluateOnNewDocument',
  'Page.enable',
  'Page.captureScreenshot',
  'Runtime.evaluate',
  'Runtime.enable',
  'Runtime.addBinding',
  'Runtime.removeBinding',
  'Target.setDiscoverTargets',
]);

/**
 * Filters CDP targets so Livery attaches to supported AI UI windows without
 * ever injecting into DevTools, chrome:// internals, or Livery Studio itself.
 */
export function isEligibleTarget(target, options = {}) {
  if (!target || target.type !== 'page' || !target.webSocketDebuggerUrl) return false;
  const url = String(target.url || '').trim();
  const title = String(target.title || '').trim();
  if (!url) return false;
  const lowUrl = url.toLowerCase();

  if (
    lowUrl.startsWith('devtools://') ||
    lowUrl.startsWith('data:') ||
    lowUrl.startsWith('about:') ||
    lowUrl.startsWith('chrome:') ||
    lowUrl.startsWith('chrome-extension:') ||
    lowUrl.startsWith('edge:') ||
    lowUrl.startsWith('blob:') ||
    lowUrl.startsWith('plugin:')
  ) {
    return false;
  }

  if (
    /^(?:untitled|launchpad)$/i.test(title) ||
    /\b(?:config studio|livery)\b/i.test(title) ||
    /\/launchpad(?:\.html)?(?:[?#]|$)/i.test(lowUrl)
  ) {
    return false;
  }

  // Never self-inject into Livery Studio (19430) or legacy Atelier Studio (19420)
  if (/^https?:\/\/(?:127\.0\.0\.1|localhost|\[::1\]):(?:19420|19430)(?:\/|\?|$)/i.test(lowUrl)) {
    return false;
  }

  // Custom Electron app schemes (app://, vscode-file://, dsh-app://, opencode://, etc.)
  if (
    lowUrl.startsWith('vscode-file://') ||
    lowUrl.startsWith('app://') ||
    lowUrl.startsWith('dsh-app://') ||
    /^[a-z][a-z0-9+.-]*-app:\/\//i.test(lowUrl) ||
    (options.platformHint && !lowUrl.startsWith('http://') && !lowUrl.startsWith('https://'))
  ) {
    return true;
  }

  if (lowUrl.startsWith('file://')) {
    return (
      Boolean(options.platformHint) ||
      /workbench|antigravity|claude|codex|chatgpt|opencode|deepseek|hermes|ollama|cursor/i.test(lowUrl) ||
      /\b(?:antigravity|claude|codex|chatgpt|opencode|deepseek|hermes|ollama|cursor)\b/i.test(title)
    );
  }

  if (/^https:\/\/(?:chatgpt\.com|chat\.openai\.com|claude\.ai|kimi\.com|www\.kimi\.com|kimi\.moonshot\.cn|chat\.deepseek\.com|gemini\.google\.com|aistudio\.google\.com|grok\.com)\b/i.test(lowUrl)) {
    return true;
  }

  const m = /^(https?):\/\/(127\.0\.0\.1|localhost|\[::1\])(?::(\d+))?(\/[^?#]*)?(?:[?#]|$)/i.exec(url);
  if (!m) return Boolean(options.platformHint);
  const pathname = (m[4] || '/').toLowerCase();
  if (/^\/(?:viewer(?:\/|$)|sandbox(?:\/|$)|stream(?:\/|$)|api(?:\/|$))/.test(pathname)) {
    return false;
  }
  const portNum = Number(m[3] || 0);
  if (options.platformHint || [3000, 4096, 8080, 9229, 11434, 11435].includes(portNum)) return true;
  if (/\b(?:antigravity|claude|codex|chatgpt|opencode|deepseek|hermes|ollama|open webui)\b/i.test(title)) {
    return true;
  }
  if (m[1].toLowerCase() === 'https' && (!title || /^127\.0\.0\.1(?::\d+)?/.test(title))) {
    return true;
  }
  return false;
}

export function isSwarmTargetInfo(target) {
  if (!target || target.type !== 'iframe') return false;
  const url = String(target.url || '').trim();
  return /^plugin:\/\/swarm--swarm_board(?:[-/?#]|$)/i.test(url);
}

export function isEligibleSwarmTarget(target) {
  if (!target || !target.webSocketDebuggerUrl) return false;
  return isSwarmTargetInfo(target);
}

function expandWildcardFile(pattern) {
  if (!pattern || !pattern.includes('*')) return [pattern];
  const parts = path.resolve(pattern).split(path.sep);
  let roots = [''];
  if (/^[a-zA-Z]:$/.test(parts[0])) {
    roots = [parts[0] + path.sep];
    parts.shift();
  }
  for (const seg of parts) {
    if (!seg) continue;
    const next = [];
    if (!seg.includes('*')) {
      for (const r of roots) {
        const c = path.join(r, seg);
        if (fs.existsSync(c)) next.push(c);
      }
    } else {
      const re = new RegExp(`^${seg.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`, 'i');
      for (const r of roots) {
        try {
          for (const entry of fs.readdirSync(r)) {
            if (re.test(entry)) next.push(path.join(r, entry));
          }
        } catch {
          // Ignore
        }
      }
    }
    roots = next;
    if (roots.length === 0) break;
  }
  return roots;
}

export function getAllPortFileSpecs(env = process.env, options = {}) {
  const defs = buildPlatformDefinitions(env);
  const dataDir = resolveDataDir({ env, dataDir: options.dataDir });
  const specs = [];
  const seen = new Set();
  for (const def of defs) {
    const files = [...(def.activePortFiles || [])];
    if (def.webAppUrl) {
      files.push(path.join(dataDir, 'web-profiles', def.id, 'DevToolsActivePort'));
    }
    for (const glob of def.msixGlobs || []) {
      for (const hit of expandWildcardFile(glob)) {
        files.push(hit);
      }
    }
    for (const f of files) {
      const resolved = path.resolve(f);
      const key = `${def.id}::${process.platform === 'win32' ? resolved.toLowerCase() : resolved}`;
      if (seen.has(key)) continue;
      seen.add(key);
      specs.push({ platformId: def.id, filePath: resolved });
    }
  }
  return specs;
}

export function readDevToolsActivePortFile(filePath) {
  try {
    if (!filePath || !fs.existsSync(filePath)) return null;
    const stat = fs.statSync(filePath);
    if (!stat.isFile() || stat.size === 0) return null;
    const firstLine = fs.readFileSync(filePath, 'utf8').split(/\r?\n/)[0]?.trim();
    const port = Number(firstLine);
    if (Number.isInteger(port) && port >= 1024 && port <= 65535) {
      return { port, filePath, mtimeMs: stat.mtimeMs };
    }
  } catch {
    // Ignore transient lock/write race
  }
  return null;
}

async function isPortAlive(port, fetchImpl = globalThis.fetch, timeoutMs = 450) {
  try {
    const res = await fetchImpl(`http://127.0.0.1:${port}/json/version`, {
      signal: AbortSignal.timeout(timeoutMs),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Discovers all live CDP endpoints across every registered platform (Electron DevToolsActivePort
 * files + explicit port + WebView2 known debug ports like Ollama 9229 if alive).
 */
export async function discoverAllCdpEndpoints(options = {}) {
  const env = options.env || process.env;
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const endpoints = [];
  const seenPorts = new Set();

  const explicit = Number(options.port || env.LIVERY_CDP_PORT || env.ANTIGRAVITY_CDP_PORT || 0);
  if (Number.isInteger(explicit) && explicit >= 1024 && explicit <= 65535) {
    seenPorts.add(explicit);
    endpoints.push({ platformId: 'antigravity', port: explicit, source: 'explicit', filePath: '' });
  }

  const specs = options.activePortSpecs || getAllPortFileSpecs(env);
  for (const spec of specs) {
    const info = readDevToolsActivePortFile(spec.filePath);
    if (!info) continue;
    if (seenPorts.has(info.port)) continue;
    if (options.verifyAlive !== false) {
      const alive = await isPortAlive(info.port, fetchImpl, options.probeTimeoutMs ?? 350);
      if (!alive) continue;
    }
    seenPorts.add(info.port);
    endpoints.push({
      platformId: spec.platformId,
      port: info.port,
      source: 'devtools-active-port',
      filePath: info.filePath,
      mtimeMs: info.mtimeMs,
    });
  }

  // Check well-known deterministic CDP ports (e.g. Ollama WebView2 9229 & ChatGPT/Codex MSIX 9333)
  if (options.probeWebView2Ports !== false) {
    const knownPorts = [
      { platformId: 'ollama', port: Number(env.LIVERY_OLLAMA_CDP_PORT || 9229), source: 'webview2-cdp' },
      { platformId: 'chatgpt', port: Number(env.LIVERY_CHATGPT_CDP_PORT || 9333), source: 'electron-fixed-cdp' },
    ];
    for (const kp of knownPorts) {
      if (Number.isInteger(kp.port) && kp.port >= 1024 && !seenPorts.has(kp.port)) {
        if (await isPortAlive(kp.port, fetchImpl, options.probeTimeoutMs ?? 300)) {
          seenPorts.add(kp.port);
          endpoints.push({ platformId: kp.platformId, port: kp.port, source: kp.source, filePath: '' });
        }
      }
    }
  }

  return endpoints;
}

export function discoverCdpPort(options = {}) {
  const env = options.env || process.env;
  const explicit = Number(options.port || env.LIVERY_CDP_PORT || env.ANTIGRAVITY_CDP_PORT || 0);
  if (Number.isInteger(explicit) && explicit >= 1024 && explicit <= 65535) return explicit;
  const specs = options.activePortSpecs || getAllPortFileSpecs(env);
  for (const spec of specs) {
    const info = readDevToolsActivePortFile(spec.filePath);
    if (info) return info.port;
  }
  return null;
}

/**
 * Watches all platform DevToolsActivePort parent directories simultaneously with fs.watch.
 */
export function watchAllDevToolsActivePorts(onChange, options = {}) {
  const env = options.env || process.env;
  const specs = options.activePortSpecs || getAllPortFileSpecs(env);
  const retryDelayMs = options.retryDelayMs ?? 25;
  const isWin = process.platform === 'win32';
  const normKey = (p) => (isWin ? path.resolve(p).toLowerCase() : path.resolve(p));

  const dirToFiles = new Map();
  const lastSeenByPath = new Map();
  const retryTimers = new Map();
  const watchers = [];
  const watchedDirs = [];
  let closed = false;

  for (const spec of specs) {
    if (!spec?.filePath) continue;
    const resolvedFile = path.resolve(spec.filePath);
    const fileKey = normKey(resolvedFile);
    const parentDir = path.dirname(resolvedFile);
    const dirKey = normKey(parentDir);

    const initial = readDevToolsActivePortFile(resolvedFile);
    if (initial) {
      lastSeenByPath.set(fileKey, { port: initial.port, mtimeMs: initial.mtimeMs });
    }

    if (!dirToFiles.has(dirKey)) {
      dirToFiles.set(dirKey, { dir: parentDir, files: [] });
    }
    const entry = dirToFiles.get(dirKey);
    const baseName = path.basename(resolvedFile);
    const baseKey = isWin ? baseName.toLowerCase() : baseName;
    if (!entry.files.some((f) => f.fileKey === fileKey)) {
      entry.files.push({ platformId: spec.platformId, filePath: resolvedFile, fileKey, baseKey });
    }
  }

  const checkFile = (item, allowRetry = true) => {
    if (closed) return;
    const info = readDevToolsActivePortFile(item.filePath);
    if (!info) {
      if (!fs.existsSync(item.filePath)) {
        lastSeenByPath.delete(item.fileKey);
        const existingTimer = retryTimers.get(item.fileKey);
        if (existingTimer) {
          clearTimeout(existingTimer);
          retryTimers.delete(item.fileKey);
        }
        return;
      }
      if (allowRetry && !retryTimers.has(item.fileKey)) {
        const t = setTimeout(() => {
          retryTimers.delete(item.fileKey);
          checkFile(item, false);
        }, retryDelayMs);
        t.unref?.();
        retryTimers.set(item.fileKey, t);
      }
      return;
    }

    const existingTimer = retryTimers.get(item.fileKey);
    if (existingTimer) {
      clearTimeout(existingTimer);
      retryTimers.delete(item.fileKey);
    }

    const prev = lastSeenByPath.get(item.fileKey);
    if (!prev || info.port !== prev.port || info.mtimeMs > prev.mtimeMs) {
      lastSeenByPath.set(item.fileKey, { port: info.port, mtimeMs: info.mtimeMs });
      if (typeof onChange === 'function') {
        try {
          onChange({ ...info, platformId: item.platformId });
        } catch {
          // Isolate callback errors
        }
      }
    }
  };

  for (const { dir, files } of dirToFiles.values()) {
    try {
      if (!fs.existsSync(dir)) continue;
      const watcher = fs.watch(dir, { persistent: false }, (_eventType, filename) => {
        if (closed) return;
        const nameKey =
          typeof filename === 'string' && filename.length > 0
            ? isWin
              ? filename.toLowerCase()
              : filename
            : null;
        for (const item of files) {
          if (nameKey && nameKey !== item.baseKey) continue;
          checkFile(item, true);
        }
      });
      watcher.on('error', () => {});
      watchers.push(watcher);
      watchedDirs.push(dir);
    } catch {
      // Ignore inaccessible dirs
    }
  }

  return {
    watchedDirs,
    close() {
      if (closed) return;
      closed = true;
      for (const t of retryTimers.values()) clearTimeout(t);
      retryTimers.clear();
      for (const w of watchers) {
        try {
          w.close();
        } catch {
          // Ignore
        }
      }
      watchers.length = 0;
    },
  };
}

async function fetchRawTargets(port, options = {}) {
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? 2000;
  const res = await fetchImpl(`http://127.0.0.1:${port}/json/list`, {
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) {
    throw new Error(`CDP /json/list returned HTTP ${res.status}`);
  }
  const targets = await res.json();
  return Array.isArray(targets) ? targets : [];
}

export async function listAllEligibleTargets(port, options = {}) {
  const targets = await fetchRawTargets(port, options);
  const platformHint = options.platformId || '';
  const annotate = (t) => ({
    ...t,
    platformId: identifyPlatformForTarget({ ...t, platformHint, portFile: options.filePath || '' }),
  });
  return {
    pageTargets: targets.filter((t) => isEligibleTarget(t, { platformHint })).map(annotate),
    swarmTargets: targets.filter(isEligibleSwarmTarget).map(annotate),
  };
}

export async function fetchBrowserWebSocketUrl(port, options = {}) {
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? 2000;
  try {
    const res = await fetchImpl(`http://127.0.0.1:${port}/json/version`, {
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const wsUrl = typeof data?.webSocketDebuggerUrl === 'string' ? data.webSocketDebuggerUrl.trim() : '';
    if (/^wss?:\/\/(?:127\.0\.0\.1|localhost|\[::1\]):\d+\//i.test(wsUrl)) {
      return wsUrl;
    }
  } catch {
    // Ignore
  }
  return null;
}

export class CdpSession {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.ws = null;
    this.nextId = 1;
    this.pending = new Map();
    this._wsHandlers = null;
    this.eventListeners = new Set();
    this.closeListeners = new Set();
    this._closedNotified = false;
  }

  isOpen() {
    return Boolean(this.ws && this.ws.readyState === WebSocket.OPEN);
  }

  onEvent(handler) {
    if (typeof handler !== 'function') return () => {};
    this.eventListeners.add(handler);
    return () => this.eventListeners.delete(handler);
  }

  onClose(handler) {
    if (typeof handler !== 'function') return () => {};
    if (this._closedNotified) return () => {};
    this.closeListeners.add(handler);
    return () => this.closeListeners.delete(handler);
  }

  _notifyClosed() {
    if (this._closedNotified) return;
    this._closedNotified = true;
    const listeners = Array.from(this.closeListeners);
    this.closeListeners.clear();
    this.eventListeners.clear();
    for (const listener of listeners) {
      try {
        listener();
      } catch {
        // Ignore
      }
    }
  }

  _detachWsHandlers(ws) {
    if (!ws || !this._wsHandlers) return;
    const { onOpen, onError, onMessage, onClose } = this._wsHandlers;
    try {
      ws.removeEventListener('open', onOpen);
      ws.removeEventListener('error', onError);
      ws.removeEventListener('message', onMessage);
      ws.removeEventListener('close', onClose);
    } catch {
      // Ignore
    }
    this._wsHandlers = null;
  }

  _rejectAllPending(err) {
    for (const [id, entry] of this.pending.entries()) {
      clearTimeout(entry.t);
      this.pending.delete(id);
      if (typeof entry.reject === 'function') entry.reject(err);
    }
  }

  connect(timeoutMs = 3000) {
    this._closedNotified = false;
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(this.wsUrl);
      this.ws = ws;
      let settled = false;
      const finishResolve = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve();
      };
      const finishReject = (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(err);
      };

      const timer = setTimeout(() => {
        try {
          ws.close();
        } catch {
          // Ignore
        }
        finishReject(new Error(`CDP WebSocket timeout connecting to ${this.wsUrl}`));
      }, timeoutMs);
      timer.unref?.();

      const onOpen = () => finishResolve();
      const onError = (err) => finishReject(new Error(err?.message || 'CDP WebSocket error'));
      const onMessage = (event) => {
        let msg;
        try {
          msg = JSON.parse(typeof event.data === 'string' ? event.data : Buffer.from(event.data).toString('utf8'));
        } catch {
          return;
        }
        if (msg && msg.id && this.pending.has(msg.id)) {
          const { resolve: resFn, reject: rejFn, t } = this.pending.get(msg.id);
          clearTimeout(t);
          this.pending.delete(msg.id);
          if (msg.error) rejFn(new Error(msg.error.message || 'CDP command failed'));
          else resFn(msg.result);
        } else if (msg && typeof msg.method === 'string' && this.eventListeners.size > 0) {
          const params = msg.params && typeof msg.params === 'object' ? msg.params : {};
          for (const listener of Array.from(this.eventListeners)) {
            try {
              listener(msg.method, params);
            } catch {
              // Isolate listener errors
            }
          }
        }
      };
      const onClose = () => {
        this._detachWsHandlers(ws);
        if (this.ws === ws) this.ws = null;
        const closedErr = new Error('CDP WebSocket closed');
        finishReject(closedErr);
        this._rejectAllPending(closedErr);
        this._notifyClosed();
      };

      this._wsHandlers = { onOpen, onError, onMessage, onClose };
      ws.addEventListener('open', onOpen);
      ws.addEventListener('error', onError);
      ws.addEventListener('message', onMessage);
      ws.addEventListener('close', onClose);
    });
  }

  send(method, params = {}, timeoutMs = 4000) {
    if (!ALLOWED_CDP_METHODS.has(method)) {
      return Promise.reject(new Error(`CDP method blocked by allowlist: ${method}`));
    }
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error('CDP WebSocket is not open'));
    }

    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP timeout on ${method}`));
      }, timeoutMs);
      t.unref?.();
      this.pending.set(id, { resolve, reject, t });
      try {
        this.ws.send(JSON.stringify({ id, method, params }));
      } catch (err) {
        clearTimeout(t);
        this.pending.delete(id);
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });
  }

  close() {
    this._rejectAllPending(new Error('CDP WebSocket closed'));
    if (this.ws) {
      const ws = this.ws;
      this.ws = null;
      this._detachWsHandlers(ws);
      try {
        if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) ws.close();
      } catch {
        // Ignore
      }
    }
    this._notifyClosed();
  }
}

export async function watchCdpTargets(port, onEvent, options = {}) {
  const browserWsUrl = options.browserWsUrl || (await fetchBrowserWebSocketUrl(port, options));
  if (!browserWsUrl) {
    return { connected: false, port, browserWsUrl: null, close() {} };
  }

  const session = new CdpSession(browserWsUrl);
  const knownSwarmUrls = new Map();
  const knownPageIds = new Set();
  let ready = false;
  let closed = false;

  const emit = (payload) => {
    if (closed || typeof onEvent !== 'function') return;
    try {
      onEvent(payload);
    } catch {
      // Isolate
    }
  };

  session.onEvent((method, params) => {
    if (closed) return;
    if (method === 'Target.targetCreated' || method === 'Target.targetInfoChanged') {
      const info = params?.targetInfo;
      if (!info || !info.targetId) return;
      const targetId = String(info.targetId);
      const wsUrl = `ws://127.0.0.1:${port}/devtools/page/${targetId}`;

      if (isSwarmTargetInfo(info)) {
        const nextUrl = String(info.url || '').trim();
        const prevUrl = knownSwarmUrls.get(targetId);
        const isNew = prevUrl === undefined;
        const urlChanged = !isNew && prevUrl !== nextUrl;
        knownSwarmUrls.set(targetId, nextUrl);
        if (isNew || urlChanged) {
          emit({
            kind: 'swarm',
            event: method,
            initial: !ready,
            isNew,
            urlChanged,
            target: {
              id: targetId,
              type: 'iframe',
              title: String(info.title || ''),
              url: nextUrl,
              parentId: String(info.parentId || ''),
              webSocketDebuggerUrl: wsUrl,
              platformId: 'antigravity',
            },
            targetInfo: info,
          });
        }
        return;
      }

      if (info.type === 'page') {
        const candidate = {
          id: targetId,
          type: 'page',
          title: String(info.title || ''),
          url: String(info.url || ''),
          webSocketDebuggerUrl: wsUrl,
        };
        if (isEligibleTarget(candidate)) {
          candidate.platformId = identifyPlatformForTarget({
            ...candidate,
            platformHint: options.platformId || '',
          });
          const isNew = !knownPageIds.has(targetId);
          knownPageIds.add(targetId);
          if (ready && isNew) {
            emit({
              kind: 'page',
              event: method,
              initial: false,
              isNew: true,
              target: candidate,
              targetInfo: info,
            });
          }
        }
      }
      return;
    }

    if (method === 'Target.targetDestroyed') {
      const targetId = params?.targetId ? String(params.targetId) : '';
      if (!targetId) return;
      if (knownPageIds.delete(targetId)) {
        emit({ kind: 'page-destroyed', event: method, initial: false, targetId });
      }
      if (knownSwarmUrls.delete(targetId)) {
        emit({ kind: 'swarm-destroyed', event: method, initial: !ready, targetId });
      }
    }
  });

  session.onClose(() => {
    if (closed) return;
    closed = true;
    knownSwarmUrls.clear();
    knownPageIds.clear();
    if (typeof options.onDisconnect === 'function') {
      try {
        options.onDisconnect();
      } catch {
        // Ignore
      }
    }
  });

  try {
    await session.connect(options.connectTimeoutMs ?? 2000);
    await session.send('Target.setDiscoverTargets', { discover: true }, options.commandTimeoutMs ?? 2500);
    ready = true;
  } catch {
    closed = true;
    session.close();
    return { connected: false, port, browserWsUrl: null, close() {} };
  }

  return {
    connected: true,
    port,
    browserWsUrl,
    close() {
      if (closed) return;
      closed = true;
      knownSwarmUrls.clear();
      knownPageIds.clear();
      session.close();
    },
  };
}
