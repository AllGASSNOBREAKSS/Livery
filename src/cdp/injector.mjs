import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DESKTOP_WALLPAPER_ID,
  detectImageMimeFromBytes,
  isDesktopWallpaperActiveId,
  resolveDesktopWallpaper,
} from '../wallpaper/desktop-wallpaper.mjs';
import { isPathInside } from '../wallpaper/discovery.mjs';
import { getMimeType } from '../wallpaper/vault.mjs';
import { CdpSession, discoverAllCdpEndpoints, isEligibleSwarmTarget, listAllEligibleTargets } from './transport.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const RUNTIME_SCRIPT_PATH = path.resolve(__dirname, '..', 'runtime', 'prism-runtime.js');

const MAX_CDP_BLOB_BYTES = 10 * 1024 * 1024;
const BLOB_CHUNK_BYTES = 512 * 1024;
const runtimeCache = { sig: '', source: '', version: '', bytes: 0 };

export function getRuntimeBundle() {
  const st = fs.statSync(RUNTIME_SCRIPT_PATH);
  const sig = `${RUNTIME_SCRIPT_PATH}:${st.size}:${Math.trunc(st.mtimeMs)}`;
  if (runtimeCache.sig === sig && runtimeCache.source) {
    return runtimeCache;
  }
  const source = fs.readFileSync(RUNTIME_SCRIPT_PATH, 'utf8');
  const version = crypto.createHash('sha256').update(source).digest('hex').slice(0, 12);
  runtimeCache.sig = sig;
  runtimeCache.source = source;
  runtimeCache.version = version;
  runtimeCache.bytes = Buffer.byteLength(source, 'utf8');
  return runtimeCache;
}

export class PrismInjector {
  constructor(options = {}) {
    if (options.runtimeSource) {
      this.runtimeSource = String(options.runtimeSource);
      this.runtimeVersion = crypto.createHash('sha256').update(this.runtimeSource).digest('hex').slice(0, 12);
      this.runtimeBytes = Buffer.byteLength(this.runtimeSource, 'utf8');
    } else {
      const bundle = getRuntimeBundle();
      this.runtimeSource = bundle.source;
      this.runtimeVersion = bundle.version;
      this.runtimeBytes = bundle.bytes;
    }

    this.wallpapersDir = options.wallpapersDir ? path.resolve(options.wallpapersDir) : null;
    this.desktopWallpaperResolver =
      typeof options.desktopWallpaperResolver === 'function'
        ? options.desktopWallpaperResolver
        : resolveDesktopWallpaper;
    this.persistSwarmGuards = Boolean(options.persistSwarmGuards);

    this.scriptIdsByTarget = new Map();
    this.scriptDigestByTarget = new Map();
    this.lastPushedDigestByTarget = new Map();

    this.swarmDigestByTarget = new Map();
    this.swarmScriptIds = new Map();
    this.swarmScriptDigestByTarget = new Map();
    this.persistentSwarmSessions = new Map();
    this._swarmSyncInFlight = new Map();
    this._lastSwarmCss = '';
    this._lastSwarmDigest = 'empty';

    this.activeSessions = new Set();
    this._bootstrapCache = new Map();
    this._swarmSnippetCache = { digest: '', source: '' };

    this.stats = {
      injectCount: 0,
      updateCount: 0,
      noopReconcileCount: 0,
      scriptAddCount: 0,
      swarmInjectCount: 0,
      swarmNoopReconcileCount: 0,
    };
    this.status = {
      connected: false,
      endpoints: [],
      targetCount: 0,
      platformsConnected: [],
      lastSyncAt: null,
      lastError: '',
    };
  }

  normalizeStablePayload(payload, platformId = '') {
    if (!payload || typeof payload !== 'object') return {};
    const { cdpStatus: _ignored, compiledSwarmCss: _ignoredSwarm, ...rest } = payload;
    return platformId ? { ...rest, targetPlatform: platformId } : rest;
  }

  computePayloadDigest(payload, preSerializedRaw) {
    const rawJson =
      typeof preSerializedRaw === 'string'
        ? preSerializedRaw
        : JSON.stringify(this.normalizeStablePayload(payload));
    return crypto
      .createHash('sha256')
      .update(`${this.runtimeVersion}:${rawJson}`)
      .digest('hex')
      .slice(0, 16);
  }

  serializePayload(payload, platformId = '') {
    const stablePayload = this.normalizeStablePayload(payload, platformId);
    const rawJson = JSON.stringify(stablePayload);
    const safeJson = rawJson.replace(/<\//g, '<\\/');
    const digest = this.computePayloadDigest(stablePayload, rawJson);
    return { rawJson, safeJson, digest };
  }

  buildBootstrapSource(payload, preSerialized, platformId = '') {
    const serialized =
      preSerialized && typeof preSerialized.safeJson === 'string' && typeof preSerialized.digest === 'string'
        ? preSerialized
        : this.serializePayload(payload, platformId);
    const cached = this._bootstrapCache.get(serialized.digest);
    if (cached) return cached;
    const source = [
      this.runtimeSource,
      `window.__PRISMDECK_VERSION__ = ${JSON.stringify(this.runtimeVersion)};`,
      `window.__PRISMDECK_DIGEST__ = ${JSON.stringify(serialized.digest)};`,
      `try { window.__PRISMDECK__?.applyUpdate(${serialized.safeJson}); } catch (_) {}`,
    ].join('\n');
    if (this._bootstrapCache.size > 24) this._bootstrapCache.clear();
    this._bootstrapCache.set(serialized.digest, source);
    return source;
  }

  buildRuntimeOnlySource() {
    return `${this.runtimeSource}\nwindow.__PRISMDECK_VERSION__ = ${JSON.stringify(this.runtimeVersion)};`;
  }

  computeSwarmDigest(compiledSwarmCss) {
    const cssText = typeof compiledSwarmCss === 'string' ? compiledSwarmCss : '';
    if (!cssText) return 'empty';
    return crypto.createHash('sha256').update(`swarm-v1:${cssText}`).digest('hex').slice(0, 16);
  }

  buildSwarmStyleSnippet(compiledSwarmCss, swarmDigest) {
    const cssText = typeof compiledSwarmCss === 'string' ? compiledSwarmCss : '';
    const digest = typeof swarmDigest === 'string' && swarmDigest ? swarmDigest : this.computeSwarmDigest(cssText);
    if (this._swarmSnippetCache.digest === digest && this._swarmSnippetCache.source) {
      return this._swarmSnippetCache.source;
    }
    const safeCss = JSON.stringify(cssText).replace(/<\//g, '<\\/');
    const safeDigest = JSON.stringify(digest);
    const source = `(function(){try{var id='prismdeck-swarm-css',css=${safeCss},dig=${safeDigest};var apply=function(moveToEnd){var el=document.getElementById(id);if(!css){if(el&&el.parentNode)el.parentNode.removeChild(el);window.__PRISMDECK_SWARM_DIGEST__=dig;return true;}var host=document.head||document.documentElement;if(!host)return false;if(!el){el=document.createElement('style');el.id=id;host.appendChild(el);}else if(el.parentNode!==host||(moveToEnd&&host.lastElementChild!==el)){host.appendChild(el);}if(el.textContent!==css){el.textContent=css;}window.__PRISMDECK_SWARM_DIGEST__=dig;return true;};var ok=apply(true);if(!ok||document.readyState==='loading'){if(typeof document.addEventListener==='function'){document.addEventListener('DOMContentLoaded',function(){try{apply(true);}catch(_){}},{once:true});}}if(document.readyState!=='complete'&&typeof window!=='undefined'&&typeof window.addEventListener==='function'){window.addEventListener('load',function(){try{apply(true);}catch(_){}},{once:true});}}catch(_){}})();`;
    this._swarmSnippetCache = { digest, source };
    return source;
  }

  buildSwarmHealthCheckExpression(compiledSwarmCss, swarmDigest) {
    const cssText = typeof compiledSwarmCss === 'string' ? compiledSwarmCss : '';
    const digest = typeof swarmDigest === 'string' && swarmDigest ? swarmDigest : this.computeSwarmDigest(cssText);
    const safeDigest = JSON.stringify(digest);
    if (!cssText) {
      return `(function(){try{return window.__PRISMDECK_SWARM_DIGEST__===${safeDigest}&&!document.getElementById('prismdeck-swarm-css');}catch(_){return false;}})()`;
    }
    return `(function(){try{if(window.__PRISMDECK_SWARM_DIGEST__!==${safeDigest})return false;var el=document.getElementById('prismdeck-swarm-css');if(!el||!el.textContent)return false;for(var n=el.nextElementSibling;n;n=n.nextElementSibling){if(n.tagName==='STYLE'||n.tagName==='LINK')return false;}return true;}catch(_){return false;}})()`;
  }

  buildSwarmRemoveSnippet() {
    return `(function(){try{var el=document.getElementById('prismdeck-swarm-css');if(el&&el.parentNode)el.parentNode.removeChild(el);delete window.__PRISMDECK_SWARM_DIGEST__;}catch(_){}})();`;
  }

  async openSession(wsUrl) {
    this.pruneSessions();
    const session = new CdpSession(wsUrl);
    this.activeSessions.add(session);
    try {
      await session.connect();
      return session;
    } catch (err) {
      this.closeSession(session);
      throw err;
    }
  }

  closeSession(session) {
    if (!session) return;
    try {
      session.close();
    } catch {
      // Ignore
    } finally {
      this.activeSessions.delete(session);
    }
  }

  pruneSessions() {
    for (const session of Array.from(this.activeSessions)) {
      const ws = session?.ws;
      if (!ws || ws.readyState === WebSocket.CLOSING || ws.readyState === WebSocket.CLOSED) {
        this.closeSession(session);
      }
    }
  }

  closeAllSessions() {
    for (const session of Array.from(this.activeSessions)) {
      this.closeSession(session);
    }
    this.closeAllPersistentSwarmSessions();
  }

  dropSwarmTarget(targetId) {
    if (!targetId) return;
    const entry = this.persistentSwarmSessions.get(targetId);
    if (entry) {
      this.persistentSwarmSessions.delete(targetId);
      if (entry.verifyTimer) clearTimeout(entry.verifyTimer);
      try {
        entry.session.close();
      } catch {
        // Ignore
      }
    }
    this.swarmScriptIds.delete(targetId);
    this.swarmScriptDigestByTarget.delete(targetId);
    this.swarmDigestByTarget.delete(targetId);
  }

  closeAllPersistentSwarmSessions() {
    for (const targetId of Array.from(this.persistentSwarmSessions.keys())) {
      this.dropSwarmTarget(targetId);
    }
  }

  pruneStaleTargets(liveTargetKeys) {
    const liveIds = new Set(liveTargetKeys || []);
    for (const id of Array.from(this.scriptIdsByTarget.keys())) {
      if (!liveIds.has(id)) this.scriptIdsByTarget.delete(id);
    }
    for (const id of Array.from(this.scriptDigestByTarget.keys())) {
      if (!liveIds.has(id)) this.scriptDigestByTarget.delete(id);
    }
    for (const id of Array.from(this.lastPushedDigestByTarget.keys())) {
      if (!liveIds.has(id)) this.lastPushedDigestByTarget.delete(id);
    }
  }

  async ensureBootstrapScriptOnNewDocument(session, targetKey, payload, serialized, platformId = '') {
    const existingId = this.scriptIdsByTarget.get(targetKey);
    const existingDigest = this.scriptDigestByTarget.get(targetKey);
    if (existingId && existingDigest === serialized.digest) return false;
    if (existingId) {
      await session.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: existingId }).catch(() => {});
      this.scriptIdsByTarget.delete(targetKey);
      this.scriptDigestByTarget.delete(targetKey);
    }
    const source = this.buildBootstrapSource(payload, serialized, platformId);
    const added = await session.send('Page.addScriptToEvaluateOnNewDocument', { source }).catch(() => null);
    if (added?.identifier) {
      this.scriptIdsByTarget.set(targetKey, added.identifier);
      this.scriptDigestByTarget.set(targetKey, serialized.digest);
    }
    this.stats.scriptAddCount++;
    return true;
  }

  async pushSingleBlob(session, mediaKey, filePath, mimeTypeOverride = '') {
    if (!fs.existsSync(filePath)) return 'skipped';
    const stat = fs.statSync(filePath);
    if (!stat.isFile() || stat.size === 0 || stat.size > MAX_CDP_BLOB_BYTES) return 'skipped';

    const hasRes = await session.send('Runtime.evaluate', {
      expression: `Boolean(window.__PRISMDECK__?.hasMediaBlob?.(${JSON.stringify(mediaKey)}))`,
      returnByValue: true,
    });
    if (hasRes?.result?.value === true) return 'cached';

    const buf = fs.readFileSync(filePath);
    const mimeType = mimeTypeOverride || detectImageMimeFromBytes(buf) || getMimeType(filePath);

    await session.send('Runtime.evaluate', {
      expression: `window.__PRISMDECK__?.beginMediaBlob?.(${JSON.stringify(mediaKey)}, ${JSON.stringify(mimeType)})`,
      returnByValue: true,
    });

    for (let offset = 0; offset < buf.length; offset += BLOB_CHUNK_BYTES) {
      const slice = buf.subarray(offset, Math.min(buf.length, offset + BLOB_CHUNK_BYTES));
      await session.send('Runtime.evaluate', {
        expression: `window.__PRISMDECK__?.appendMediaBlobChunk?.(${JSON.stringify(mediaKey)}, ${JSON.stringify(slice.toString('base64'))})`,
        returnByValue: true,
      });
    }

    await session.send('Runtime.evaluate', {
      expression: `window.__PRISMDECK__?.finishMediaBlob?.(${JSON.stringify(mediaKey)})`,
      returnByValue: true,
    });
    return 'pushed';
  }

  async syncMediaBlobsForSession(session, payload, wallpapersDir, options = {}) {
    if (!payload?.config?.wallpaper?.enabled) return false;
    const activeId = payload.config.wallpaper.activeId;
    if (isDesktopWallpaperActiveId(activeId)) {
      if (payload.desktopWallpaper && payload.desktopWallpaper.available === false) return false;
      const desktopWp =
        options.desktopWallpaper?.filePath
          ? options.desktopWallpaper
          : this.desktopWallpaperResolver();
      if (!desktopWp?.available || !desktopWp.filePath) return false;
      const versionKey = String(payload.desktopWallpaper?.versionKey || desktopWp.versionKey || '');
      if (!versionKey) return false;
      return (
        (await this.pushSingleBlob(
          session,
          `${DESKTOP_WALLPAPER_ID}:${versionKey}`,
          desktopWp.filePath,
          payload.desktopWallpaper?.mimeType || desktopWp.mimeType || ''
        )) === 'pushed'
      );
    }

    const rootDir = wallpapersDir ? path.resolve(wallpapersDir) : this.wallpapersDir;
    if (!rootDir || !Array.isArray(payload.vault)) return false;
    const wp = payload.vault.find((i) => i.id === activeId);
    if (!wp || wp.kind === 'web' || !wp.mediaRel) return false;

    const itemDir = path.resolve(rootDir, wp.id);
    if (!isPathInside(rootDir, itemDir)) return false;
    const mediaPath = path.resolve(itemDir, wp.mediaRel);
    if (isPathInside(itemDir, mediaPath) && fs.existsSync(mediaPath)) {
      const stat = fs.statSync(mediaPath);
      if (stat.isFile() && stat.size > 0 && stat.size <= MAX_CDP_BLOB_BYTES) {
        return (await this.pushSingleBlob(session, `${wp.id}:${wp.mediaRel}:${stat.size}`, mediaPath)) === 'pushed';
      }
    }
    return false;
  }

  async injectTargetSession(session, targetKey, payload, serialized, platformId, options = {}) {
    await this.ensureBootstrapScriptOnNewDocument(session, targetKey, payload, serialized, platformId);
    await session.send('Runtime.evaluate', {
      expression: this.buildRuntimeOnlySource(),
      awaitPromise: false,
      returnByValue: true,
    });
    await this.syncMediaBlobsForSession(session, payload, options.wallpapersDir, options).catch(() => false);
    await session.send('Runtime.evaluate', {
      expression: `window.__PRISMDECK_DIGEST__ = ${JSON.stringify(serialized.digest)}; try { window.__PRISMDECK__?.applyUpdate(${serialized.safeJson}); } catch (_) {}`,
      awaitPromise: false,
      returnByValue: true,
    });
    this.lastPushedDigestByTarget.set(targetKey, serialized.digest);
    this.stats.injectCount++;
  }

  async reconcileTargetSession(session, targetKey, payload, serialized, platformId, options = {}) {
    const check = await session.send('Runtime.evaluate', {
      expression: `(() => ({ has: Boolean(window.__PRISMDECK__), version: window.__PRISMDECK_VERSION__ || null, digest: window.__PRISMDECK_DIGEST__ || null }))()`,
      returnByValue: true,
    });
    const state = check?.result?.value;
    if (!state?.has || state.version !== this.runtimeVersion) {
      await this.injectTargetSession(session, targetKey, payload, serialized, platformId, options);
      return 'injected';
    }
    const scriptId = this.scriptIdsByTarget.get(targetKey);
    const scriptDigest = this.scriptDigestByTarget.get(targetKey);
    if (!scriptId || scriptDigest !== serialized.digest) {
      await this.ensureBootstrapScriptOnNewDocument(session, targetKey, payload, serialized, platformId);
    }
    if (state.digest !== serialized.digest || this.lastPushedDigestByTarget.get(targetKey) !== serialized.digest) {
      await this.syncMediaBlobsForSession(session, payload, options.wallpapersDir, options).catch(() => false);
      await session.send('Runtime.evaluate', {
        expression: `window.__PRISMDECK_DIGEST__ = ${JSON.stringify(serialized.digest)}; try { window.__PRISMDECK__?.applyUpdate(${serialized.safeJson}); } catch (_) {}`,
        awaitPromise: false,
        returnByValue: true,
      });
      this.lastPushedDigestByTarget.set(targetKey, serialized.digest);
      this.stats.updateCount++;
      return 'updated';
    }
    this.stats.noopReconcileCount++;
    return 'noop';
  }

  async syncSwarmTargets(swarmTargets, payload) {
    const swarmCss = typeof payload?.compiledSwarmCss === 'string' ? payload.compiledSwarmCss : '';
    const swarmDigest = this.computeSwarmDigest(swarmCss);
    this._lastSwarmCss = swarmCss;
    this._lastSwarmDigest = swarmDigest;
    if (!Array.isArray(swarmTargets) || swarmTargets.length === 0) return { syncedCount: 0 };

    let syncedCount = 0;
    for (const target of swarmTargets) {
      if (!isEligibleSwarmTarget(target)) continue;
      let session = null;
      try {
        session = await this.openSession(target.webSocketDebuggerUrl);
        const liveCheck = await session
          .send('Runtime.evaluate', {
            expression: this.buildSwarmHealthCheckExpression(swarmCss, swarmDigest),
            returnByValue: true,
          })
          .catch(() => null);
        if (liveCheck?.result?.value === true) {
          this.stats.swarmNoopReconcileCount++;
          syncedCount++;
          continue;
        }
        const source = this.buildSwarmStyleSnippet(swarmCss, swarmDigest);
        await session.send('Page.addScriptToEvaluateOnNewDocument', { source }).catch(() => {});
        await session.send('Runtime.evaluate', { expression: source, returnByValue: true });
        this.stats.swarmInjectCount++;
        syncedCount++;
      } catch {
        // Non-fatal
      } finally {
        this.closeSession(session);
      }
    }
    return { syncedCount };
  }

  /**
   * Synchronizes all live CDP endpoints across every enabled desktop platform.
   */
  async syncAllEndpoints(endpoints, payload, options = {}) {
    const epList = Array.isArray(endpoints) ? endpoints : await discoverAllCdpEndpoints(options);
    const enabledMap = payload?.config?.platforms || {};
    const liveKeys = [];
    const connectedPlatforms = new Set();
    let totalTargets = 0;

    for (const ep of epList) {
      if (enabledMap[ep.platformId] === false) continue;
      let listed;
      try {
        listed = await listAllEligibleTargets(ep.port, {
          ...options,
          platformId: ep.platformId,
          filePath: ep.filePath,
        });
      } catch {
        continue;
      }

      for (const target of listed.pageTargets) {
        const platId = target.platformId || ep.platformId || 'antigravity';
        if (enabledMap[platId] === false) continue;
        const targetKey = `${ep.port}:${target.id}`;
        liveKeys.push(targetKey);
        const serialized = this.serializePayload(payload, platId);
        let session = null;
        try {
          session = await this.openSession(target.webSocketDebuggerUrl);
          if (options.reconcileOnly) {
            await this.reconcileTargetSession(session, targetKey, payload, serialized, platId, options);
          } else {
            await this.injectTargetSession(session, targetKey, payload, serialized, platId, options);
          }
          totalTargets++;
          connectedPlatforms.add(platId);
        } catch {
          // Non-fatal per target
        } finally {
          this.closeSession(session);
        }
      }

      if (listed.swarmTargets.length > 0 && enabledMap.antigravity !== false) {
        await this.syncSwarmTargets(listed.swarmTargets, payload);
      }
    }

    this.pruneStaleTargets(liveKeys);
    this.pruneSessions();

    this.status = {
      connected: totalTargets > 0,
      endpoints: epList.map((e) => ({ platformId: e.platformId, port: e.port, source: e.source })),
      targetCount: totalTargets,
      platformsConnected: [...connectedPlatforms],
      lastSyncAt: new Date().toISOString(),
      lastError: '',
    };
    return this.getStatus();
  }

  async injectIntoPort(port, payload, options = {}) {
    return this.syncAllEndpoints(
      [{ platformId: options.platformId || 'antigravity', port, source: 'explicit', filePath: '' }],
      payload,
      { ...options, reconcileOnly: false }
    );
  }

  async reconcilePort(port, payload, options = {}) {
    return this.syncAllEndpoints(
      [{ platformId: options.platformId || 'antigravity', port, source: 'explicit', filePath: '' }],
      payload,
      { ...options, reconcileOnly: true }
    );
  }

  async removeFromAllEndpoints(endpoints, options = {}) {
    const epList = Array.isArray(endpoints) ? endpoints : await discoverAllCdpEndpoints(options);
    let removed = 0;
    for (const ep of epList) {
      let listed;
      try {
        listed = await listAllEligibleTargets(ep.port, options);
      } catch {
        continue;
      }
      for (const target of listed.pageTargets) {
        const targetKey = `${ep.port}:${target.id}`;
        let session = null;
        try {
          session = await this.openSession(target.webSocketDebuggerUrl);
          await session
            .send('Runtime.evaluate', {
              expression: 'try { window.__PRISMDECK__?.destroy?.(); } catch (_) {}',
              returnByValue: true,
            })
            .catch(() => {});
          const oldId = this.scriptIdsByTarget.get(targetKey);
          if (oldId) {
            await session.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: oldId }).catch(() => {});
            this.scriptIdsByTarget.delete(targetKey);
            this.scriptDigestByTarget.delete(targetKey);
          }
          this.lastPushedDigestByTarget.delete(targetKey);
          removed++;
        } catch {
          // Ignore
        } finally {
          this.closeSession(session);
        }
      }
      for (const st of listed.swarmTargets) {
        let session = null;
        try {
          session = await this.openSession(st.webSocketDebuggerUrl);
          await session.send('Runtime.evaluate', { expression: this.buildSwarmRemoveSnippet(), returnByValue: true }).catch(() => {});
        } catch {
          // Ignore
        } finally {
          this.closeSession(session);
        }
      }
    }
    this.closeAllSessions();
    this.status = {
      connected: false,
      endpoints: [],
      targetCount: 0,
      platformsConnected: [],
      lastSyncAt: new Date().toISOString(),
      lastError: '',
    };
    return removed;
  }

  getStatus() {
    return {
      ...this.status,
      runtimeVersion: this.runtimeVersion,
      runtimeBytes: this.runtimeBytes,
      stats: { ...this.stats },
    };
  }
}
