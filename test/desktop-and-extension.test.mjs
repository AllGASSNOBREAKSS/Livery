import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { ensureStudioIcon } from '../engine/desktop/icon-gen.mjs';
import { buildNativeStudioBinary, detectDesktopCapabilities } from '../engine/desktop/native-app.mjs';

test('ensureStudioIcon generates a valid multi-size PNG-in-ICO file', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'livery-ico-'));
  try {
    const out = ensureStudioIcon(tmpDir);
    assert.ok(fs.existsSync(out.iconPath));
    const buf = fs.readFileSync(out.iconPath);
    assert.equal(buf.readUInt16LE(0), 0);
    assert.equal(buf.readUInt16LE(2), 1);
    assert.equal(buf.readUInt16LE(4), 4);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('MV3 browser extension files are valid and present', () => {
  const manifest = JSON.parse(fs.readFileSync(path.resolve('extension/manifest.json'), 'utf8'));
  assert.equal(manifest.manifest_version, 3);
  assert.ok(manifest.host_permissions.includes('https://chatgpt.com/*'));
  assert.ok(manifest.host_permissions.includes('https://claude.ai/*'));
  assert.ok(manifest.host_permissions.includes('https://kimi.com/*'));
  assert.ok(manifest.host_permissions.includes('https://chat.deepseek.com/*'));
  assert.ok(fs.existsSync(path.resolve('extension/background.js')));
  assert.ok(fs.existsSync(path.resolve('extension/content.js')));
  assert.ok(fs.existsSync(path.resolve('extension/popup.html')));
});

test('buildNativeStudioBinary compiles valid Windows PE executable when csc.exe is available', { skip: process.platform !== 'win32' }, () => {
  const cap = detectDesktopCapabilities();
  if (!cap.cscAvailable) return;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'livery-bin-'));
  try {
    const build = buildNativeStudioBinary({ dataDir: tmpDir, force: true });
    assert.ok(fs.existsSync(build.binaryPath));
    const hdr = fs.readFileSync(build.binaryPath).subarray(0, 2);
    assert.equal(hdr.toString('ascii'), 'MZ');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
