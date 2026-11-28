import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { migrateLegacyData } from '../engine/config/paths.mjs';
import { DEFAULT_CONFIG, mergeConfigPatch, resolveAppLook, themeDefaultsPatch, validateConfig } from '../engine/config/schema.mjs';
import { ConfigStore } from '../engine/config/store.mjs';
import { THEMES } from '../shared/themes.ts';

test('there are 40 themes with unique ids and 6 categories', () => {
  assert.equal(THEMES.length, 40);
  assert.equal(new Set(THEMES.map((t) => t.id)).size, 40);
  assert.equal(new Set(THEMES.map((t) => t.cat)).size, 6);
});

test('validateConfig clamps every range and rejects junk', () => {
  const c = validateConfig({ themeId: 'nope', glass: 500, blur: -3, dim: 99, edge: 'x', wallpaper: 'javascript:alert(1)', tweaks: { accent: 'red', fontSize: 99, sidebar: 'weird', font: 'comic' } });
  assert.equal(c.themeId, DEFAULT_CONFIG.themeId);
  assert.equal(c.glass, 95);
  assert.equal(c.blur, 0);
  assert.equal(c.dim, 80);
  assert.equal(c.edge, 'specular');
  assert.equal(c.wallpaper, 'theme');
  assert.equal(c.tweaks.accent, 'theme');
  assert.equal(c.tweaks.fontSize, 20);
  assert.equal(c.tweaks.sidebar, 'show');
  assert.equal(c.tweaks.font, 'theme');
});

test('wallpaper values follow the v2 grammar', () => {
  for (const ok of ['theme', 'desktop', 'dither:waves', 'vault:abc-123', 'we:1846805813', 'builtin:b-gold']) assert.equal(validateConfig({ wallpaper: ok }).wallpaper, ok);
  for (const bad of ['img:http://x', 'vault:../../etc', 'we:']) assert.equal(validateConfig({ wallpaper: bad }).wallpaper, 'theme');
});

test('a v1 config migrates to the nearest v2 theme and keeps its intent', () => {
  const v1 = { version: 2, theme: { preset: 'tokyo-night', glassBlur: 22, surfaceOpacity: 0.4, accentColor: '#FF00AA' }, wallpaper: { enabled: true, activeId: '__desktop__', dim: 0.3 }, platforms: { kimi: false }, ui: { launchOnStartup: true } };
  const c = validateConfig(v1);
  assert.equal(c.version, 3);
  assert.equal(c.themeId, 'tokyo');
  assert.equal(c.blur, 22);
  assert.equal(c.glass, 40);
  assert.equal(c.dim, 30);
  assert.equal(c.wallpaper, 'desktop');
  assert.equal(c.tweaks.accent, '#ff00aa');
  assert.equal(c.perApp.kimi.enabled, false);
});

test('patches merge per app and themeDefaultsPatch mirrors Studio', () => {
  let c = mergeConfigPatch(DEFAULT_CONFIG, { perApp: { chatgpt: { themeId: 'dracula' } } });
  c = mergeConfigPatch(c, { perApp: { chatgpt: { enabled: false } }, tweaks: { zen: true } });
  assert.equal(c.perApp.chatgpt.themeId, 'dracula');
  assert.equal(c.perApp.chatgpt.enabled, false);
  assert.equal(c.tweaks.zen, true);
  assert.equal(c.tweaks.sidebar, 'show');
  const d = themeDefaultsPatch('terminal');
  assert.equal(d.tweaks.scanlines, true);
  assert.equal(resolveAppLook(mergeConfigPatch(DEFAULT_CONFIG, { perApp: { kimi: { themeId: 'paper' } } }), 'kimi').themeId, 'paper');
});

test('ConfigStore persists and recovers from a corrupt file', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'livery-cfg-'));
  try {
    const s = new ConfigStore({ dataDir: dir });
    s.load();
    s.update({ themeId: 'aurora' });
    const s2 = new ConfigStore({ dataDir: dir });
    assert.equal(s2.load().config.themeId, 'aurora');
    fs.writeFileSync(path.join(dir, 'config.json'), '{broken');
    const s3 = new ConfigStore({ dataDir: dir });
    assert.equal(s3.load().config.themeId, 'clear');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('v1 data folder migrates once and leaves MIGRATED.txt', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'livery-mig-'));
  try {
    const legacy = path.join(root, 'old');
    const target = path.join(root, 'new');
    fs.mkdirSync(path.join(legacy, 'wallpapers', 'x'), { recursive: true });
    fs.writeFileSync(path.join(legacy, 'config.json'), '{"version":2}');
    fs.writeFileSync(path.join(legacy, 'wallpapers', 'x', 'media.png'), 'png');
    fs.mkdirSync(target);
    assert.equal(migrateLegacyData(target, { legacyDirs: [legacy] }), legacy);
    assert.ok(fs.existsSync(path.join(target, 'wallpapers', 'x', 'media.png')));
    assert.ok(fs.existsSync(path.join(legacy, 'MIGRATED.txt')));
    assert.equal(migrateLegacyData(target, { legacyDirs: [legacy] }), null);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
