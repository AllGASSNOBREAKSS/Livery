import assert from 'node:assert/strict';
import test from 'node:test';
import { isEligibleSwarmTarget, isEligibleTarget } from '../engine/cdp/transport.mjs';
import { ADAPTERS, adapterFor } from '../engine/platforms/adapters/index.mjs';
import { PLATFORM_DEFINITIONS, PLATFORM_IDS, identifyPlatformForTarget } from '../engine/platforms/registry.mjs';

test('the registry holds exactly the supported apps', () => {
  assert.deepEqual([...PLATFORM_IDS].sort(), ['antigravity', 'chatgpt', 'claude', 'codex', 'cursor', 'deepseek', 'grok', 'opencode']);
  for (const gone of ['antigravity-ide', 'kimi', 'ollama', 'hermes', 'gemini']) assert.ok(!PLATFORM_IDS.includes(gone), `${gone} should be removed`);
});

test('every supported app has an adapter with region selectors', () => {
  for (const id of PLATFORM_IDS) {
    const a = ADAPTERS[id];
    assert.ok(a, `adapter for ${id}`);
    assert.ok(a.regions.nav.length && a.regions.composer.length, `regions for ${id}`);
    assert.deepEqual(Object.keys(adapterFor(id)).sort(), ['noGeometry', 'preserve', 'regions']);
  }
});

test('isEligibleTarget accepts desktop & web AI windows and rejects Studio and DevTools', () => {
  assert.equal(
    isEligibleTarget({ type: 'page', url: 'app://./index.html', title: 'Antigravity', webSocketDebuggerUrl: 'ws://127.0.0.1:9000/1' }),
    true
  );
  assert.equal(
    isEligibleTarget({ type: 'page', url: 'https://chatgpt.com/', title: 'ChatGPT', webSocketDebuggerUrl: 'ws://127.0.0.1:9000/2' }),
    true
  );
  assert.equal(
    isEligibleTarget({ type: 'page', url: 'http://127.0.0.1:19430/?desktop=1', title: 'Livery', webSocketDebuggerUrl: 'ws://127.0.0.1:9000/3' }),
    false
  );
  assert.equal(
    isEligibleTarget({ type: 'page', url: 'devtools://devtools/bundled/inspector.html', title: 'DevTools', webSocketDebuggerUrl: 'ws://127.0.0.1:9000/4' }),
    false
  );
  assert.equal(
    isEligibleSwarmTarget({ type: 'iframe', url: 'plugin://swarm--swarm_board-1/index.html', webSocketDebuggerUrl: 'ws://127.0.0.1:9000/5' }),
    true
  );
  assert.equal(
    isEligibleTarget({ type: 'page', url: 'dsh-app://app/', title: 'DeepSeek Harness', webSocketDebuggerUrl: 'ws://127.0.0.1:9000/6' }),
    true
  );
  assert.equal(
    isEligibleTarget(
      { type: 'page', url: 'custom://main/view', title: 'Workspace', webSocketDebuggerUrl: 'ws://127.0.0.1:9000/7' },
      { platformHint: 'opencode' }
    ),
    true
  );
});

test('identifyPlatformForTarget resolves platform accurately by URL, title, or portFile', () => {
  assert.equal(identifyPlatformForTarget({ url: 'https://claude.ai/new', title: 'Claude' }), 'claude');
  assert.equal(identifyPlatformForTarget({ url: 'app://./index.html', title: 'Codex' }), 'codex');
  assert.equal(identifyPlatformForTarget({ url: 'app://-/index.html', title: 'ChatGPT' }), 'chatgpt');
  assert.equal(identifyPlatformForTarget({ url: 'dsh-app://app/', title: 'DeepSeek Harness' }), 'deepseek');
  assert.equal(identifyPlatformForTarget({ url: 'https://grok.com/', title: 'Grok' }), 'grok');
  assert.equal(identifyPlatformForTarget({ url: 'vscode-file://vscode-app/workbench.html', title: 'Antigravity IDE' }), null);
  assert.equal(identifyPlatformForTarget({ url: 'app://./index.html', title: 'App', portFile: 'C:\\Users\\x\\AppData\\Roaming\\ai.opencode.desktop\\DevToolsActivePort' }), 'opencode');
});

test('platform registry configures fixed CDP port for ChatGPT/Codex and Glass web fallback for Claude', () => {
  const byId = Object.fromEntries(PLATFORM_DEFINITIONS.map((p) => [p.id, p]));
  assert.equal(byId.claude.blocksRemoteDebugFlag, true);
  assert.equal(byId.claude.webAppUrl, 'https://claude.ai');
  assert.equal(byId.chatgpt.defaultDebugPort, 9333);
  assert.equal(byId.codex.defaultDebugPort, 9333);
});
