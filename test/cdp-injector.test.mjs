import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import test from 'node:test';
import { PrismInjector } from '../src/cdp/injector.mjs';
import { DEFAULT_CONFIG } from '../src/config/schema.mjs';
import { compileThemeCss } from '../src/themes/compiler.mjs';

function acceptWs(req, socket) {
  const key = req.headers['sec-websocket-key'];
  const accept = crypto
    .createHash('sha1')
    .update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
    .digest('base64');
  socket.write(
    [
      'HTTP/1.1 101 Switching Protocols',
      'Upgrade: websocket',
      'Connection: Upgrade',
      `Sec-WebSocket-Accept: ${accept}`,
      '',
      '',
    ].join('\r\n')
  );
}

function sendWsText(socket, text) {
  const payload = Buffer.from(text, 'utf8');
  const len = payload.length;
  let hdr;
  if (len < 126) {
    hdr = Buffer.from([0x81, len]);
  } else {
    hdr = Buffer.alloc(4);
    hdr[0] = 0x81;
    hdr[1] = 126;
    hdr.writeUInt16BE(len, 2);
  }
  socket.write(Buffer.concat([hdr, payload]));
}

function decodeWsFrames(chunk, state) {
  state.buf = Buffer.concat([state.buf, chunk]);
  const out = [];
  while (state.buf.length >= 2) {
    const b0 = state.buf[0];
    const b1 = state.buf[1];
    const masked = (b1 & 0x80) !== 0;
    let len = b1 & 0x7f;
    let offset = 2;
    if (len === 126) {
      if (state.buf.length < 4) break;
      len = state.buf.readUInt16BE(2);
      offset = 4;
    } else if (len === 127) {
      if (state.buf.length < 10) break;
      len = Number(state.buf.readBigUInt64BE(2));
      offset = 10;
    }
    const maskLen = masked ? 4 : 0;
    if (state.buf.length < offset + maskLen + len) break;
    const mask = masked ? state.buf.subarray(offset, offset + 4) : null;
    const data = Buffer.from(state.buf.subarray(offset + maskLen, offset + maskLen + len));
    if (mask) {
      for (let i = 0; i < data.length; i++) data[i] ^= mask[i % 4];
    }
    state.buf = state.buf.subarray(offset + maskLen + len);
    if ((b0 & 0x0f) === 0x8) continue;
    out.push(data.toString('utf8'));
  }
  return out;
}

test('PrismInjector injects, reconciles no-op, and removes cleanly on mock CDP server', async () => {
  const commands = [];
  let port = 0;
  const server = http.createServer((req, res) => {
    if (req.url === '/json/list') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify([
          {
            id: 'target-claude-1',
            type: 'page',
            title: 'Claude',
            url: 'https://claude.ai/new',
            webSocketDebuggerUrl: `ws://127.0.0.1:${port}/devtools/page/target-claude-1`,
          },
        ])
      );
      return;
    }
    res.writeHead(404);
    res.end();
  });

  let injectedPresent = false;
  let injectedVersion = null;
  let injectedDigest = null;

  const sockets = new Set();
  server.on('connection', (sock) => {
    sockets.add(sock);
    sock.on('close', () => sockets.delete(sock));
  });

  server.on('upgrade', (req, socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    acceptWs(req, socket);
    const frameState = { buf: Buffer.alloc(0) };
    socket.on('data', (chunk) => {
      for (const raw of decodeWsFrames(chunk, frameState)) {
        const msg = JSON.parse(raw);
        commands.push(msg.method);
        if (msg.method === 'Page.addScriptToEvaluateOnNewDocument') {
          sendWsText(socket, JSON.stringify({ id: msg.id, result: { identifier: 'script-1' } }));
        } else if (msg.method === 'Runtime.evaluate') {
          const expr = String(msg.params?.expression || '');
          if (expr.includes('window.__PRISMDECK_VERSION__') && expr.includes('has:')) {
            sendWsText(
              socket,
              JSON.stringify({
                id: msg.id,
                result: { result: { value: { has: injectedPresent, version: injectedVersion, digest: injectedDigest } } },
              })
            );
          } else {
            if (expr.includes('__PRISMDECK__') && expr.includes('applyUpdate')) {
              const m = /window\.__PRISMDECK_DIGEST__\s*=\s*"([^"]+)"/.exec(expr);
              if (m) injectedDigest = m[1];
              injectedPresent = true;
            }
            if (expr.includes('window.__PRISMDECK_VERSION__ =')) {
              const vm = /window\.__PRISMDECK_VERSION__\s*=\s*"([^"]+)"/.exec(expr);
              if (vm) injectedVersion = vm[1];
              injectedPresent = true;
            }
            if (expr.includes('destroy?.()')) {
              injectedPresent = false;
            }
            sendWsText(socket, JSON.stringify({ id: msg.id, result: { result: { value: true } } }));
          }
        } else {
          sendWsText(socket, JSON.stringify({ id: msg.id, result: {} }));
        }
      }
    });
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  port = server.address().port;

  try {
    const injector = new PrismInjector({
      desktopWallpaperResolver: () => ({ available: false }),
    });
    const payload = {
      config: DEFAULT_CONFIG,
      compiledCss: compileThemeCss(DEFAULT_CONFIG),
      compiledSwarmCss: '',
      vault: [],
      desktopWallpaper: { available: false },
      studioUrl: 'http://127.0.0.1:19430',
    };

    const st1 = await injector.injectIntoPort(port, payload, { platformId: 'claude' });
    assert.equal(st1.connected, true);
    assert.equal(st1.targetCount, 1);
    assert.ok(st1.platformsConnected.includes('claude'));
    assert.equal(injector.stats.injectCount, 1);

    const st2 = await injector.reconcilePort(port, payload, { platformId: 'claude' });
    assert.equal(st2.connected, true);
    assert.equal(injector.stats.noopReconcileCount, 1);

    const removed = await injector.removeFromAllEndpoints([{ platformId: 'claude', port }]);
    assert.equal(removed, 1);
    assert.ok(commands.includes('Page.removeScriptToEvaluateOnNewDocument'));
  } finally {
    for (const s of sockets) s.destroy();
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }
});
