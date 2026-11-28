import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { LiveryEngine } from '../engine/core.mjs';
import { LiveryServer } from '../engine/server/http-server.mjs';
import { checkWallpaperSize, readImageSize } from '../engine/wallpaper/render.mjs';

/** A PNG header is enough for the size check. */
function png(w, h) {
  const b = Buffer.alloc(64);
  b.writeUInt32BE(0x89504e47, 0);
  b.writeUInt32BE(0x0d0a1a0a, 4);
  b.writeUInt32BE(13, 8);
  b.write('IHDR', 12, 'ascii');
  b.writeUInt32BE(w, 16);
  b.writeUInt32BE(h, 20);
  return b;
}

const TOKEN = 't0ken-abcdefghijklmnop';

// The engine is never started here, so it never discovers or touches real apps.
async function withServer(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'livery-srv-'));
  const engine = new LiveryEngine({ dataDir: dir, log: { info() {}, warn() {}, error() {} } });
  const server = new LiveryServer({ engine, token: TOKEN, mediaKey: 'media-key-abcdefghijk', extensionKey: 'ext-key-abcdefghijklmnopqrstu' });
  const { url } = await server.listen(0);
  try {
    await fn({ url, engine, auth: { Authorization: `Bearer ${TOKEN}` } });
  } finally {
    await engine.stop();
    await server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('API requires the bearer token, rejects foreign origins, keeps health public', () =>
  withServer(async ({ url, auth }) => {
    assert.equal((await fetch(`${url}/api/health`)).status, 200);
    assert.equal((await fetch(`${url}/api/config`)).status, 401);
    assert.equal((await fetch(`${url}/api/config`, { headers: { ...auth, Origin: 'https://evil.example' } })).status, 403);
    const ok = await fetch(`${url}/api/config`, { headers: { ...auth, Origin: 'http://tauri.localhost' } });
    assert.equal(ok.status, 200);
    assert.equal(ok.headers.get('access-control-allow-origin'), 'http://tauri.localhost');
    assert.equal((await fetch(`${url}/api/ext/payload`)).status, 401);
  }));

test('PATCH /api/config applies theme defaults and validates', () =>
  withServer(async ({ url, auth }) => {
    const res = await fetch(`${url}/api/config`, { method: 'PATCH', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ themeId: 'terminal', glass: 9999 }) });
    const c = await res.json();
    assert.equal(c.themeId, 'terminal');
    assert.equal(c.glass, 95);
    assert.equal(c.tweaks.scanlines, true);
  }));

test('uploads under 2560×1440 are rejected with the exact message', () =>
  withServer(async ({ url, auth }) => {
    const res = await fetch(`${url}/api/wallpapers/upload`, { method: 'POST', headers: { ...auth, 'X-Filename': 'small.png' }, body: png(1920, 1080) });
    assert.equal(res.status, 422);
    const j = await res.json();
    assert.equal(j.error, 'Too small: 1920×1080. Upload at least 2560×1440; 3840×2160 (4K) or 7680×4320 (8K) look best.');
  }));

test('a 4K image upload is accepted and listed for Studio and the panel', () =>
  withServer(async ({ url, auth, engine }) => {
    const res = await fetch(`${url}/api/wallpapers/upload?apply=0`, { method: 'POST', headers: { ...auth, 'X-Filename': 'big.png' }, body: png(3840, 2160) });
    assert.equal(res.status, 201);
    const j = await res.json();
    assert.equal(j.uploads.length, 1);
    assert.equal(j.uploads[0].width, 3840);
    assert.ok(engine.backgroundList().some((b) => b.group === 'upload'));
  }));

test('a theme payload is produced per app and paused apps get none', () =>
  withServer(async ({ engine }) => {
    const p = engine.payloadFor({ platformId: 'chatgpt' });
    assert.equal(p.platformId, 'chatgpt');
    assert.ok(p.css.length > 1000);
    assert.ok(p.hints['app-bg'].length > 0);
    engine.applyPatch({ perApp: { chatgpt: { enabled: false } } });
    assert.equal(engine.payloadFor({ platformId: 'chatgpt' }), null);
  }));

test('image header sizes and shape rules', () => {
  const f = path.join(os.tmpdir(), `livery-${Date.now()}.png`);
  fs.writeFileSync(f, png(7680, 4320));
  assert.deepEqual(readImageSize(f), { width: 7680, height: 4320 });
  fs.rmSync(f);
  assert.equal(checkWallpaperSize(3840, 2160).ok, true);
  assert.match(checkWallpaperSize(2560, 2560).message, /^Wrong shape/);
});
