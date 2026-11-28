import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { findStaleSelections, parseLooseJson, readProject } from '../engine/wallpaper/we.mjs';

test('project files tolerate a BOM, comments and trailing commas', () => {
  assert.deepEqual(parseLooseJson('\uFEFF{ "title": "x", // c\n "type": "video", }'), { title: 'x', type: 'video' });
});

test('default projects can use <folder>.json instead of project.json', () => {
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'livery-we-')), 'arsenal');
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'arsenal.json'), '{"title":"Arsenal","type":"scene",}');
  assert.equal(readProject(dir).data.title, 'Arsenal');
});

test('stale "last used" references are reported, not thrown', () => {
  const we = fs.mkdtempSync(path.join(os.tmpdir(), 'livery-wecfg-'));
  const cfg = { huzai: { general: { wallpaperconfig: { selectedwallpapers: { Monitor0: { file: 'D:/nope/steamapps/workshop/content/431960/1846805813/scene.pkg' } } } } } };
  fs.writeFileSync(path.join(we, 'config.json'), JSON.stringify(cfg));
  const s = findStaleSelections([we]);
  assert.equal(s.length, 1);
  assert.equal(s[0].workshopId, '1846805813');
});
