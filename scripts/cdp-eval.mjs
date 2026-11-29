/**
 * Dev helper: evaluates an expression in the first page target on a CDP port and prints the result.
 * Usage: node scripts/cdp-eval.mjs <port> "<expression>"
 */
const [port, expression] = process.argv.slice(2);
const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
const t = list.find((x) => x.type === 'page' && !/^(devtools|data|about):/.test(x.url));
const ws = new WebSocket(t.webSocketDebuggerUrl);
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id !== 1) return;
  const r = m.result;
  console.log(r?.exceptionDetails ? `ERROR ${r.exceptionDetails.exception?.description}` : JSON.stringify(r?.result?.value, null, 1));
  ws.close();
};
ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, returnByValue: true, awaitPromise: true } }));
