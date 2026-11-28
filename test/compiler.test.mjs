import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_CONFIG, mergeConfigPatch } from '../engine/config/schema.mjs';
import { compileThemeCss, contrastRatio, dayNightThemeId, scrimFor } from '../engine/themes/compiler.mjs';
import { PLATFORM_HINTS } from '../engine/themes/hints.mjs';
import { THEMES } from '../shared/themes.ts';

const PLATFORMS = ['chatgpt', 'codex', 'claude', 'kimi', 'deepseek', 'ollama', 'antigravity', 'opencode'];

test('all 40 themes compile for every platform with no animation or full-screen filter blur', () => {
  for (const t of THEMES) {
    for (const p of PLATFORMS) {
      const { css } = compileThemeCss(mergeConfigPatch(DEFAULT_CONFIG, { themeId: t.id }), p);
      assert.ok(css.includes('html[data-livery="on"]'), `${t.id}/${p}`);
      assert.doesNotMatch(css, /@keyframes|animation\s*:/);
      assert.doesNotMatch(css, /[^-]filter\s*:\s*blur/);
      assert.doesNotMatch(css, /will-change/);
    }
  }
});

test('blur only comes from the runtime-assigned attribute, and roles are targeted, not broad selectors', () => {
  const { css } = compileThemeCss(DEFAULT_CONFIG, 'kimi');
  const blurRules = css.split('\n').filter((l) => /backdrop-filter:\s*blur/.test(l));
  assert.equal(blurRules.length, 1);
  assert.match(blurRules[0], /\[data-livery-blur="1"\]/);
  assert.doesNotMatch(css, /\[class\*="sidebar"\]/);
  for (const role of ['composer', 'task-panel', 'search', 'sidebar', 'app-bg']) assert.ok(css.includes(`[data-livery-role="${role}"]`), role);
});

test('tweaks emit visible rules and undo cleanly', () => {
  const on = mergeConfigPatch(DEFAULT_CONFIG, {
    tweaks: {
      sidebar: 'hidden',
      taskPanel: false,
      zen: true,
      composer: 'floating',
      chatWidth: 'wide',
      density: 'compact',
      hideUpgrade: true,
      hideDisclaimer: true,
      hideModelPicker: true,
      bubble: 'accent',
      fontSize: 16,
      accent: '#ff0000',
    },
  });
  const css = compileThemeCss(on, 'chatgpt').css;
  const needles = [
    '[data-livery-role="sidebar"] { display: none',
    '[data-livery-role="task-panel"] { display: none',
    'border-radius: 26px',
    'max-width: 1040px',
    'padding: 6px 12px',
    '[data-livery-role="disclaimer"] { display: none',
    '[data-livery-role="model-picker"] { display: none',
    '--lv-accent: #ff0000',
    'font-size: var(--lv-fs)',
  ];
  for (const needle of needles) assert.ok(css.includes(needle), needle);
  const off = compileThemeCss(DEFAULT_CONFIG, 'chatgpt').css;
  assert.ok(!off.includes('border-radius: 26px'));
  assert.ok(!off.includes('[data-livery-role="disclaimer"] { display: none'));
});

test('degraded hosts lose 40% blur and effects', () => {
  const cfg = mergeConfigPatch(DEFAULT_CONFIG, { blur: 20, tweaks: { glow: true } });
  const a = compileThemeCss(cfg, 'codex').look;
  const b = compileThemeCss(cfg, 'codex', '', { degraded: true }).look;
  assert.equal(a.blur, 20);
  assert.equal(b.blur, 12);
  assert.equal(b.effects.glow, false);
});

test('contrast scrim reaches 4.5:1', () => {
  const s = scrimFor('#ffffff', '#c0c0c0');
  const mixed = [192, 192, 192].map((v) => v * (1 - s.alpha));
  assert.ok(contrastRatio([255, 255, 255], mixed) >= 4.5);
  assert.equal(scrimFor('#ffffff', '#000000').alpha, 0);
});

test('day/night switches between light and dark variants', () => {
  assert.equal(dayNightThemeId('midnight', true, new Date(2026, 0, 1, 12)), 'daylight');
  assert.equal(dayNightThemeId('midnight', true, new Date(2026, 0, 1, 22)), 'midnight');
  assert.equal(dayNightThemeId('paper', true, new Date(2026, 0, 1, 22)), 'clear');
});

test('hints keep v1 verified selectors as roles and never use bare sidebar class matches', () => {
  assert.ok(PLATFORM_HINTS.kimi.sidebar.includes('.sidebar'));
  assert.ok(PLATFORM_HINTS.chatgpt['app-bg'].some((s) => s.includes('app-shell-main')));
  assert.ok(PLATFORM_HINTS.claude.composer.includes('fieldset'));
  for (const h of Object.values(PLATFORM_HINTS)) for (const sels of Object.values(h)) for (const s of sels) assert.notEqual(s, '[class*="sidebar"]');
});
