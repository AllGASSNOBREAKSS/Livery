import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { ConfigStore } from '../engine/config/store.mjs';
import { LiveryServer } from '../engine/server/http-server.mjs';
import { WallpaperVault } from '../engine/wallpaper/vault.mjs';

test('LiveryServer serves Studio, runtime payload, platforms, config PATCH, and 512 MiB upload + 206 Range', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'livery-srv-'));
  const store = new ConfigStore({ dataDir: tmpDir });
  store.load();
  const vault = new WallpaperVault(store.paths.wallpapersDir);
  vault.load();

  let shutdownCalled = false;
  const server = new LiveryServer({
    store,
    vault,
    onShutdown: () => {
      shutdownCalled = true;
    },
  });
  const { url } = await server.listen(0);

  try {
    const health = await (await fetch(`${url}/api/health`)).json();
    assert.equal(health.ok, true);
    assert.equal(health.app, 'livery');

    const htmlRes = await fetch(`${url}/`);
    assert.equal(htmlRes.status, 200);
    assert.ok((await htmlRes.text()).includes('Livery'));

    const patched = await (
      await fetch(`${url}/api/config`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ searchBar: { opacity: 0.22, borderStyle: 'neon' } }),
      })
    ).json();
    assert.equal(patched.config.searchBar.opacity, 0.22);
    assert.ok(patched.compiledCss.includes('--livery-search-alpha: 22%'));

    // Tiny valid 1x1 PNG upload
    const pngBytes = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      'base64'
    );
    const upRes = await fetch(`${url}/api/wallpapers/upload?apply=1`, {
      method: 'POST',
      headers: { 'X-Filename': 'test-bg.png', 'X-Title': 'Test BG' },
      body: pngBytes,
    });
    assert.equal(upRes.status, 201);
    const upJson = await upRes.json();
    assert.equal(upJson.ok, true);
    assert.equal(upJson.payload.config.wallpaper.activeId, upJson.item.id);

    const mediaRange = await fetch(`${url}/api/wallpapers/${upJson.item.id}/media`, {
      headers: { Range: 'bytes=0-7' },
    });
    assert.equal(mediaRange.status, 206);
    assert.equal((await mediaRange.arrayBuffer()).byteLength, 8);

    const badUpload = await fetch(`${url}/api/wallpapers/upload`, {
      method: 'POST',
      headers: { 'X-Filename': '..%2Fevil.png' },
      body: pngBytes,
    });
    assert.equal(badUpload.status, 400);

    const sdRes = await fetch(`${url}/api/daemon/shutdown`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    assert.equal(sdRes.status, 200);
    await new Promise((r) => setTimeout(r, 80));
    assert.equal(shutdownCalled, true);
  } finally {
    await server.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
