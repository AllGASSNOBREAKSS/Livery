import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { migrateLegacyData } from '../engine/config/paths.mjs';
import { DEFAULT_CONFIG, mergeConfigPatch, resolveAppLook, themeDefaultsPatch, validateConfig } from '../engine/config/schema.mjs';
import { ConfigStore } from '../engine/config/store.mjs';
import { THEMES } from '../shared/themes.ts';

test('exactly ten themes exist, with unique ids, rendered art and no fonts', () => {
  assert.deepEqual(THEMES.map((t) => t.id), ['smoke', 'chrome', 'terminal', 'blueprint', 'anime', 'neon', 'comic', 'lofi-dusk', 'aurora', 'sakura-moon']);
  assert.equal(new Set(THEMES.map((t) => t.name)).size, THEMES.length);
  for (const t of THEMES) assert.equal(t.image, `art/${t.id}.jpg`);
  for (const t of THEMES) {
    assert.equal(t.font, undefined, `${t.id} must not set a font`);
    assert.ok(['glass', 'solid'].includes(t.nav.style));
    if (t.nav.style === 'solid') assert.equal(t.nav.blur, 0);
  }
  // A mix: not everything is glass.
  assert.ok(THEMES.filter((t) => t.nav.style === 'solid').length >= 3);
});

test('validateConfig clamps every range and rejects junk', () => {
  const c = validateConfig({ themeId: 'nope', opacity: 500, blur: -3, dim: 99, wallpaper: 'javascript:alert(1)', tweaks: { font: 'comic' }, backdrop: 'x' });
  assert.equal(c.themeId, DEFAULT_CONFIG.themeId);
  assert.equal(c.opacity, 100);
  assert.equal(c.blur, 0);
  assert.equal(c.dim, 80);
  assert.equal(c.wallpaper, 'theme');
  assert.equal(c.backdrop, true);
  assert.equal(c.tweaks, undefined);
});

test('wallpaper values follow the v2.1 grammar', () => {
  for (const ok of ['theme', 'builtin:b-gold', 'vault:abc_1', 'we:3395317680']) assert.equal(validateConfig({ wallpaper: ok }).wallpaper, ok);
  for (const bad of ['desktop', 'dither:veil', 'file:///c:/x', 'we:../../x']) assert.equal(validateConfig({ wallpaper: bad }).wallpaper, 'theme');
});

test('older theme ids map onto the seven themes', () => {
  assert.equal(validateConfig({ themeId: 'clear' }).themeId, 'smoke');
  assert.equal(validateConfig({ themeId: 'synthwave' }).themeId, 'neon');
  assert.equal(validateConfig({ themeId: 'newsprint' }).themeId, 'comic');
  const v1 = validateConfig({ version: 2, theme: { preset: 'cyberpunk', enabled: true }, wallpaper: { activeId: 'abc', dim: 0.3 } });
  assert.equal(v1.themeId, 'neon');
  assert.equal(v1.wallpaper, 'vault:abc');
  assert.equal(v1.dim, 30);
});

test('patches merge per app and themeDefaultsPatch resets the wallpaper look', () => {
  let c = mergeConfigPatch(DEFAULT_CONFIG, { perApp: { claude: { themeId: 'comic' } } });
  c = mergeConfigPatch(c, { perApp: { claude: { enabled: false } } });
  assert.deepEqual(c.perApp.claude, { enabled: false, themeId: 'comic' });
  assert.equal(resolveAppLook(c, 'claude').themeId, 'comic');
  assert.equal(resolveAppLook(c, 'chatgpt').themeId, DEFAULT_CONFIG.themeId);
  assert.deepEqual(themeDefaultsPatch('terminal'), { themeId: 'terminal', dim: 35, blur: 0, opacity: 100 });
  assert.equal(mergeConfigPatch(c, { perApp: { kimi: { enabled: false } } }).perApp.kimi, undefined);
});

test('ConfigStore persists and recovers from a corrupt file', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'livery-cfg-'));
  try {
    const s = new ConfigStore({ dataDir: dir });
    s.load();
    s.update({ themeId: 'anime' });
    const s2 = new ConfigStore({ dataDir: dir });
    assert.equal(s2.load().config.themeId, 'anime');
    fs.writeFileSync(path.join(dir, 'config.json'), '{broken');
    const s3 = new ConfigStore({ dataDir: dir });
    assert.equal(s3.load().config.themeId, 'smoke');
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
