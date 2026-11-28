import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_CONFIG } from '../engine/config/schema.mjs';
import { compileSwarmCss, compileThemeCss } from '../engine/themes/compiler.mjs';
import { listPresets } from '../engine/themes/presets.mjs';

test('compileThemeCss emits searchBar variables, wallpaper backdrop, and all platform selectors', () => {
  const css = compileThemeCss({
    ...DEFAULT_CONFIG,
    searchBar: { enabled: true, opacity: 0.28, blur: 30, borderStyle: 'neon', radius: 22, glowIntensity: 0.8 },
    wallpaper: { ...DEFAULT_CONFIG.wallpaper, enabled: true, opacity: 0.85, blur: 6, dim: 0.25, vignette: 0.3, saturation: 1.2 },
  });

  assert.ok(css.includes('#livery-wallpaper-root'));
  assert.ok(css.includes('--livery-search-alpha: 28%'));
  assert.ok(css.includes('--livery-search-blur: 30px'));
  assert.ok(css.includes('--livery-search-radius: 22px'));
  assert.ok(css.includes('data-livery-platform="chatgpt"'));
  assert.ok(css.includes('data-livery-platform="claude"'));
  assert.ok(css.includes('data-livery-platform="kimi"'));
  assert.ok(css.includes('data-livery-platform="ollama"'));
  assert.ok(css.includes('data-livery-platform="opencode"'));
  assert.ok(css.includes('data-livery-platform="deepseek"'));
});

test('all 18 presets compile cleanly and compileSwarmCss respects theme.enabled', () => {
  for (const preset of listPresets('en')) {
    const css = compileThemeCss({ ...DEFAULT_CONFIG, theme: { ...DEFAULT_CONFIG.theme, preset: preset.id } });
    assert.ok(css.includes('--background'), `Preset ${preset.id} missing --background`);
  }
  assert.equal(compileSwarmCss({ ...DEFAULT_CONFIG, theme: { ...DEFAULT_CONFIG.theme, enabled: false } }), '');
  assert.ok(compileSwarmCss(DEFAULT_CONFIG).includes('backdrop-filter'));
});
