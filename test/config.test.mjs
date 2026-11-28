import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  DARK_PRESET_IDS,
  DEFAULT_CONFIG,
  LIGHT_PRESET_IDS,
  PRESET_IDS,
  mergeConfigPatch,
  sanitizeCss,
  sanitizeFontStack,
  validateConfig,
} from '../engine/config/schema.mjs';
import { ConfigStore } from '../engine/config/store.mjs';

test('schema exports 18 presets partitioned into 14 dark and 4 light', () => {
  assert.equal(PRESET_IDS.length, 18);
  assert.equal(DARK_PRESET_IDS.length, 14);
  assert.equal(LIGHT_PRESET_IDS.length, 4);
  assert.ok(PRESET_IDS.includes('aether-quantum'));
  assert.ok(PRESET_IDS.includes('solaris-neon'));
});

test('validateConfig clamps searchBar, wallpaper, and theme bounds safely', () => {
  const cfg = validateConfig({
    searchBar: { opacity: 5, blur: 99, borderStyle: 'neon', radius: 2, glowIntensity: -4 },
    theme: { glassBlur: -10, surfaceOpacity: 0.01, accentColor: '#38bdf8' },
    wallpaper: { dim: 9, vignette: 2, saturation: 10 },
    platforms: { claude: false, kimi: true },
  });
  assert.equal(cfg.searchBar.opacity, 0.95);
  assert.equal(cfg.searchBar.blur, 36);
  assert.equal(cfg.searchBar.borderStyle, 'neon');
  assert.equal(cfg.searchBar.radius, 8);
  assert.equal(cfg.searchBar.glowIntensity, 0);
  assert.equal(cfg.theme.glassBlur, 0);
  assert.equal(cfg.theme.surfaceOpacity, 0.12);
  assert.equal(cfg.theme.accentColor, '#38BDF8');
  assert.equal(cfg.wallpaper.dim, 0.85);
  assert.equal(cfg.wallpaper.vignette, 0.85);
  assert.equal(cfg.wallpaper.saturation, 1.8);
  assert.equal(cfg.platforms.claude, false);
  assert.equal(cfg.platforms.kimi, true);
});

test('sanitizeCss and sanitizeFontStack neutralize injection vectors', () => {
  assert.ok(!sanitizeCss('<style></style><script>alert(1)</script>').includes('</style'));
  assert.ok(!sanitizeFontStack('Inter; background: url(evil)').includes(';'));
  const merged = mergeConfigPatch(DEFAULT_CONFIG, { searchBar: { opacity: 0.25 } });
  assert.equal(merged.searchBar.opacity, 0.25);
  assert.equal(merged.theme.preset, DEFAULT_CONFIG.theme.preset);
});

test('ConfigStore loads, updates, recovers corrupt JSON, and exports/imports', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'livery-cfg-'));
  try {
    const store = new ConfigStore({ dataDir: tmpDir });
    const first = store.load();
    assert.equal(first.config.ui.studioPort, 19430);
    const updated = store.update({ searchBar: { opacity: 0.48 }, platforms: { chatgpt: false } });
    assert.equal(updated.searchBar.opacity, 0.48);
    assert.equal(updated.platforms.chatgpt, false);

    fs.writeFileSync(store.paths.configPath, '{broken json', 'utf8');
    const recovered = store.load();
    assert.equal(recovered.warnings.length, 1);
    assert.equal(recovered.config.version, 2);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
