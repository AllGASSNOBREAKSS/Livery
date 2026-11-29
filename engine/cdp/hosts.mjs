import crypto from 'node:crypto';
import fs from 'node:fs';
import { CdpSession, isEligibleSwarmTarget, listAllEligibleTargets } from './transport.mjs';

/**
 * Persistent CDP host manager.
 *
 * One WebSocket per themed page target, kept open so the in-page runtime can talk back through the
 * `livery` binding (Runtime.addBinding). Nothing is sent while nothing changes: payloads are only
 * pushed when their digest differs from what the page already has, and media/fonts are pushed once
 * per document when the runtime asks for them.
 */
const BLOB_CHUNK_BYTES = 1024 * 1024;
export const MAX_PUSH_BYTES = 96 * 1024 * 1024;
const BINDING = 'livery';

function digestOf(str) {
  return crypto.createHash('sha1').update(str).digest('hex').slice(0, 16);
}

function js(v) {
  const LS = String.fromCharCode(0x2028);
  const PS = String.fromCharCode(0x2029);
  const BS = String.fromCharCode(92);
  return JSON.stringify(v).split('</').join(`<${BS}/`).split(LS).join(`${BS}u2028`).split(PS).join(`${BS}u2029`);
}

export class HostManager {
  /**
   * @param {object} o
   * @param {() => string} o.runtimeSource   bundled livery-runtime.js
   * @param {(host) => object|null} o.payloadFor  payload for a host, or null to leave it unthemed
   * @param {(key: string, host) => ({filePath, mime}|null)} o.resolveMedia
   * @param {(host, msg) => void} o.onMessage
   * @param {(event, data) => void} [o.onChange]
   * @param {object} [o.log]
   */
  constructor(o) {
    this.runtimeSource = o.runtimeSource;
    this.payloadFor = o.payloadFor;
    this.resolveMedia = o.resolveMedia;
    this.onMessage = o.onMessage || (() => {});
    this.onChange = o.onChange || (() => {});
    this.log = o.log || console;
    this.hosts = new Map();
    this.attaching = new Map();
    this.swarmDone = new Map();
    this.swarmCss = '';
  }

  get runtimeVersion() {
    return digestOf(this.runtimeSource());
  }

  list() {
    return [...this.hosts.values()];
  }

  status() {
    const hosts = this.list().map((h) => ({
      key: h.key,
      platformId: h.platformId,
      port: h.port,
      title: h.title,
      url: h.url.slice(0, 120),
      surfaces: h.surfaces,
      perf: h.perf,
      degraded: h.degraded,
      focused: h.focused,
      attachedAt: h.attachedAt,
    }));
    return {
      connected: hosts.length > 0,
      targetCount: hosts.length,
      platformsConnected: [...new Set(hosts.map((h) => h.platformId))],
      hosts,
    };
  }

  /** Reconciles the set of attached targets against the given endpoints. */
  async syncEndpoints(endpoints) {
    const live = new Set();
    for (const ep of endpoints) {
      let listed;
      try {
        listed = await listAllEligibleTargets(ep.port, { platformId: ep.platformId, filePath: ep.filePath });
      } catch {
        continue;
      }
      for (const t of listed.pageTargets) {
        const key = `${ep.port}:${t.id}`;
        live.add(key);
        const existing = this.hosts.get(key);
        if (existing) {
          existing.title = t.title || existing.title;
          existing.url = t.url || existing.url;
          if (existing.platformId !== t.platformId && t.platformId) {
            existing.platformId = t.platformId;
            await this.push(existing).catch(() => {});
          }
          continue;
        }
        await this.attach(ep, t).catch((err) => this.log.warn?.(`attach ${key} failed: ${err.message}`));
      }
      if (listed.swarmTargets.length) await this.syncSwarm(listed.swarmTargets).catch(() => {});
    }
    for (const [key, host] of this.hosts) {
      if (!live.has(key) && endpoints.some((e) => e.port === host.port)) this.detach(host, false);
    }
    for (const [key, host] of this.hosts) {
      if (!endpoints.some((e) => e.port === host.port)) this.detach(host, false);
      void key;
    }
  }

  async attach(ep, target) {
    const key = `${ep.port}:${target.id}`;
    if (this.hosts.has(key) || this.attaching.has(key)) return;
    const payload = this.payloadFor({ platformId: target.platformId, key });
    if (!payload) return;
    const job = (async () => {
      const session = new CdpSession(target.webSocketDebuggerUrl);
      await session.connect(3000);
      const host = {
        key,
        port: ep.port,
        targetId: target.id,
        platformId: target.platformId || ep.platformId,
        title: target.title || '',
        url: target.url || '',
        session,
        scriptId: null,
        scriptDigest: '',
        pushedDigest: '',
        surfaces: null,
        perf: null,
        degraded: false,
        focused: false,
        focusedAt: 0,
        screen: null,
        attachedAt: new Date().toISOString(),
      };
      session.onEvent((method, params) => {
        if (method === 'Runtime.bindingCalled' && params?.name === BINDING) this.handleBinding(host, params.payload);
      });
      session.onClose(() => {
        if (this.hosts.get(key) === host) {
          this.hosts.delete(key);
          this.onChange('detached', host);
        }
      });
      await session.send('Runtime.addBinding', { name: BINDING });
      await session.send('Runtime.enable');
      await session.send('Page.enable');
      this.hosts.set(key, host);
      await this.push(host, { inject: true });
      this.onChange('attached', host);
    })();
    this.attaching.set(key, job);
    try {
      await job;
    } finally {
      this.attaching.delete(key);
    }
  }

  detach(host, remove = false) {
    if (!host) return;
    this.hosts.delete(host.key);
    if (remove) return;
    try {
      host.session.close();
    } catch {
      // Ignore
    }
  }

  bootstrapSource(serialized, dg) {
    return `${this.runtimeSource()}
;try{window.__LIVERY__&&window.__LIVERY__.applyUpdate(${serialized},${js(dg)})}catch(_){}`;
  }

  /**
   * Sends the host whatever part of its payload changed. The payload has three parts with their
   * own digests: core (CSS, theme, adapter), wall (wallpaper + look) and panel. A wallpaper switch
   * or a slider move sends only the wall part; nothing is re-injected.
   * With `inject`, (re)installs the runtime and the on-new-document bootstrap first.
   */
  async push(host, { inject = false, force = false } = {}) {
    const payload = this.payloadFor(host);
    if (!payload) {
      await this.unstyle(host);
      return 'off';
    }
    const { wall, panel, ...core } = payload;
    const dg = { c: digestOf(`${this.runtimeVersion}:${js(core)}`), w: digestOf(js(wall)), p: digestOf(js(panel)) };
    const full = `${dg.c}:${dg.w}:${dg.p}`;
    const serialized = js(payload);
    inject ||= !host.pushedDigest || host.runtimeVersion !== this.runtimeVersion;
    const s = host.session;
    if (host.scriptDigest !== full) {
      if (host.scriptId) await s.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: host.scriptId }).catch(() => {});
      const added = await s.send('Page.addScriptToEvaluateOnNewDocument', { source: this.bootstrapSource(serialized, dg) }).catch(() => null);
      host.scriptId = added?.identifier || null;
      host.scriptDigest = full;
    }
    if (inject) {
      const state = await this.evaluate(host, `(() => ({ active: Boolean(window.__LIVERY__), v: window.__LIVERY_VERSION__ || null, d: window.__LIVERY__ ? window.__LIVERY__.digest() : null }))()`);
      if (!state?.active || state.v !== this.runtimeVersion) {
        await this.evaluate(host, `${this.runtimeSource()}
;window.__LIVERY_VERSION__=${js(this.runtimeVersion)};true`);
        host.pushedDigest = '';
      } else {
        host.pushedDigest = state.d || '';
        if (state.d === full && !force) {
          host.runtimeVersion = this.runtimeVersion;
          return 'noop';
        }
      }
      host.runtimeVersion = this.runtimeVersion;
    }
    if (!force && host.pushedDigest === full) return 'noop';
    const [pc, pw, pp] = String(host.pushedDigest || '').split(':');
    if (!force && pc && pc === dg.c) {
      if (pw !== dg.w) await this.evaluate(host, `window.__LIVERY__&&window.__LIVERY__.applyWall(${js(wall)},${js(dg.w)});true`);
      if (pp !== dg.p) await this.evaluate(host, `window.__LIVERY__&&window.__LIVERY__.applyPanel(${js(panel)},${js(dg.p)});true`);
      host.pushedDigest = full;
      return 'pushed';
    }
    await this.evaluate(host, `window.__LIVERY_VERSION__=${js(this.runtimeVersion)};window.__LIVERY__&&window.__LIVERY__.applyUpdate(${serialized},${js(dg)});true`);
    host.pushedDigest = full;
    return 'pushed';
  }

  async pushAll(options = {}) {
    const results = await Promise.allSettled(this.list().map((h) => this.push(h, options)));
    return results.filter((r) => r.status === 'fulfilled' && r.value === 'pushed').length;
  }

  async evaluate(host, expression, timeoutMs = 4000) {
    const res = await host.session.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: false }, timeoutMs);
    if (res?.exceptionDetails) throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text || 'Runtime evaluation failed');
    return res?.result?.value;
  }

  /** Streams a file into the page as a Blob under `key`, in 1 MB base64 chunks. */
  async pushBlob(host, key, filePath, mime) {
    let stat;
    try {
      stat = fs.statSync(filePath);
    } catch {
      return false;
    }
    if (!stat.isFile() || stat.size === 0 || stat.size > MAX_PUSH_BYTES) return false;
    const has = await this.evaluate(host, `Boolean(window.__LIVERY__&&window.__LIVERY__.hasBlob(${js(key)}))`);
    if (has === true) return true;
    await this.evaluate(host, `window.__LIVERY__&&window.__LIVERY__.blobBegin(${js(key)},${js(mime)})`);
    const fd = fs.openSync(filePath, 'r');
    try {
      const buf = Buffer.allocUnsafe(BLOB_CHUNK_BYTES);
      let offset = 0;
      while (offset < stat.size) {
        const n = fs.readSync(fd, buf, 0, BLOB_CHUNK_BYTES, offset);
        if (n <= 0) break;
        await this.evaluate(host, `window.__LIVERY__&&window.__LIVERY__.blobChunk(${js(key)},"${buf.subarray(0, n).toString('base64')}")`, 10000);
        offset += n;
      }
    } finally {
      fs.closeSync(fd);
    }
    await this.evaluate(host, `window.__LIVERY__&&window.__LIVERY__.blobEnd(${js(key)})`);
    return true;
  }

  async pushData(host, id, data) {
    await this.evaluate(host, `window.__LIVERY__&&window.__LIVERY__.respond(${js(id)},${js(data)})`).catch(() => {});
  }

  handleBinding(host, raw) {
    let msg;
    try {
      msg = JSON.parse(String(raw));
    } catch {
      return;
    }
    if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return;
    if (msg.type === 'need' && Array.isArray(msg.keys)) {
      void this.serveNeeds(host, msg.keys.slice(0, 64));
      return;
    }
    if (msg.type === 'hello') {
      host.screen = msg.screen || null;
      if (msg.digest !== host.pushedDigest) host.pushedDigest = msg.digest || '';
    }
    if (msg.type === 'surfaces') host.surfaces = { ...msg.counts };
    if (msg.type === 'perf') {
      host.perf = msg.perf || null;
      if (typeof msg.perf?.degraded === 'boolean') host.degraded = msg.perf.degraded;
    }
    if (msg.type === 'focus') {
      host.focused = Boolean(msg.focused);
      if (host.focused) host.focusedAt = Date.now();
    }
    try {
      this.onMessage(host, msg);
    } catch (err) {
      this.log.warn?.(`binding handler: ${err.message}`);
    }
  }

  async serveNeeds(host, keys) {
    for (const key of keys) {
      if (typeof key !== 'string' || key.length > 200) continue;
      const media = await Promise.resolve(this.resolveMedia(key, host)).catch(() => null);
      if (!media) {
        await this.evaluate(host, `window.__LIVERY__&&window.__LIVERY__.blobMissing(${js(key)})`).catch(() => {});
        continue;
      }
      await this.pushBlob(host, key, media.filePath, media.mime).catch(() => false);
    }
  }

  async unstyle(host) {
    await this.evaluate(host, 'try{window.__LIVERY__&&window.__LIVERY__.destroy();delete window.__LIVERY_VERSION__}catch(_){};true').catch(() => {});
    if (host.scriptId) {
      await host.session.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: host.scriptId }).catch(() => {});
    }
    host.scriptId = null;
    host.scriptDigest = '';
    host.pushedDigest = '';
    host.runtimeVersion = '';
  }

  /** Removes Livery from every attached page and closes all sessions. */
  async removeAll() {
    const hosts = this.list();
    await Promise.allSettled(
      hosts.map(async (h) => {
        await this.unstyle(h);
        await h.session.send('Runtime.removeBinding', { name: BINDING }).catch(() => {});
        this.detach(h);
      })
    );
    return hosts.length;
  }

  closeAll() {
    for (const h of this.list()) this.detach(h);
  }

  /** Antigravity Swarm sidecar iframes get a one-shot transparent background. */
  async syncSwarm(targets) {
    const css = this.swarmCss;
    for (const t of targets) {
      if (!isEligibleSwarmTarget(t)) continue;
      const mark = `${t.id}:${digestOf(css)}`;
      if (this.swarmDone.get(t.id) === mark) continue;
      const session = new CdpSession(t.webSocketDebuggerUrl);
      try {
        await session.connect(2000);
        const src = `(function(){try{var e=document.getElementById('livery-swarm-css');var c=${js(css)};if(!c){if(e)e.remove();return}if(!e){e=document.createElement('style');e.id='livery-swarm-css';(document.head||document.documentElement).appendChild(e)}e.textContent=c}catch(_){}})()`;
        await session.send('Page.addScriptToEvaluateOnNewDocument', { source: src }).catch(() => {});
        await session.send('Runtime.evaluate', { expression: src });
        this.swarmDone.set(t.id, mark);
      } catch {
        // Non-fatal
      } finally {
        session.close();
      }
    }
  }

  /** CDP screenshot of one host, for verification. Returns a PNG buffer. */
  async screenshot(host) {
    const res = await host.session.send('Page.captureScreenshot', { format: 'png' }, 15000);
    return res?.data ? Buffer.from(res.data, 'base64') : null;
  }
}
