import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_CONFIG, validateConfig } from '../engine/config/schema.mjs';
import { PLATFORM_IDS } from '../engine/platforms/registry.mjs';
import { compileThemeCss, contrastRatio, runtimeTheme, resolveLook, THEMES } from '../engine/themes/compiler.mjs';

const cfg = (p = {}) => validateConfig({ ...DEFAULT_CONFIG, ...p });

test('all seven themes compile for every app with no animation and no full-screen filter', () => {
  for (const t of THEMES) {
    for (const p of PLATFORM_IDS) {
      const { css } = compileThemeCss(cfg({ themeId: t.id }), p);
      assert.ok(css.includes('[data-livery-clear]'), 'sweep rule');
      assert.ok(css.includes('[data-livery-region="nav"]'), 'nav region');
      assert.ok(!/@keyframes|animation:/.test(css), `${t.id}/${p} has animation`);
      assert.ok(!/#livery-wallpaper {[^}]*filter:/.test(css), 'no CSS filter on the wallpaper layer');
      assert.ok(!/font-family/.test(css), 'themes never change fonts');
    }
  }
});

test('the takeover never targets broad class selectors', () => {
  const { css } = compileThemeCss(cfg(), 'chatgpt');
  assert.ok(!css.includes('[class*="sidebar') && !css.includes('[class*=sidebar'));
  // Blur only through region variables (nav + composer), never on cleared containers.
  assert.ok(css.includes('[data-livery-clear] { background: transparent !important;'));
  assert.equal(css.split(" backdrop-filter:").length - 1, 2);
});

test('glass themes blur the nav; solid themes never blur', () => {
  for (const t of THEMES) {
    const rt = runtimeTheme(resolveLook(cfg({ themeId: t.id }), 'chatgpt'), [120, 60, 200]);
    if (t.nav.style === 'solid') assert.equal(rt.nav.blur, 0, t.id);
    else assert.ok(rt.nav.blur > 0 && rt.nav.glass, t.id);
  }
  // Anime Glass tints its nav from the wallpaper's dominant colour.
  const anime = runtimeTheme(resolveLook(cfg({ themeId: 'anime' }), 'chatgpt'), [200, 100, 50]);
  assert.ok(anime.nav.rgb[0] > anime.nav.rgb[2]);
});

test('degraded hosts lose blur but keep a firm tint', () => {
  const rt = runtimeTheme(resolveLook(cfg({ themeId: 'smoke' }), 'chatgpt', { degraded: true }), [0, 0, 0]);
  assert.equal(rt.nav.glass, false);
  assert.equal(rt.nav.blur, 0);
  assert.ok(rt.nav.alpha >= 0.72);
});

test('each theme has readable text on its own art and menus', () => {
  for (const t of THEMES) {
    const art = [t.wallLuma, t.wallLuma, t.wallLuma];
    const best = Math.max(contrastRatio(art, [255, 255, 255].map((_, i) => [parseInt(t.light.slice(1, 3), 16), parseInt(t.light.slice(3, 5), 16), parseInt(t.light.slice(5, 7), 16)][i])), contrastRatio(art, [parseInt(t.dark.slice(1, 3), 16), parseInt(t.dark.slice(3, 5), 16), parseInt(t.dark.slice(5, 7), 16)]));
    assert.ok(best >= 4.5, `${t.id}: ${best}`);
  }
});
