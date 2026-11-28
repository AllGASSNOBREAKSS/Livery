/**
 * Runtime → engine messages. Inside a CDP-attached page this is the `livery` binding
 * (Runtime.addBinding). Inside the Companion extension, the content script installs
 * `__LIVERY_BRIDGE__` in its isolated world before loading the runtime.
 */
type Sender = (json: string) => void

function sender(): Sender | null {
  const g = globalThis as unknown as { __LIVERY_BRIDGE__?: Sender; livery?: Sender }
  if (typeof g.__LIVERY_BRIDGE__ === "function") return g.__LIVERY_BRIDGE__
  if (typeof g.livery === "function") return g.livery
  return null
}

export function send(msg: Record<string, unknown>): boolean {
  try {
    const s = sender()
    if (!s) return false
    s(JSON.stringify(msg))
    return true
  } catch {
    return false
  }
}

/** Request/response over the bridge: the engine answers through __LIVERY__.respond(id, data). */
const waiting = new Map<string, (data: unknown) => void>()
let seq = 0

export function request<T = unknown>(type: string, body: Record<string, unknown> = {}, timeoutMs = 8000): Promise<T> {
  return new Promise((resolve, reject) => {
    const id = `r${Date.now().toString(36)}${(seq++).toString(36)}`
    const t = setTimeout(() => { waiting.delete(id); reject(new Error("timeout")) }, timeoutMs)
    waiting.set(id, (d) => { clearTimeout(t); resolve(d as T) })
    if (!send({ type, id, ...body })) { clearTimeout(t); waiting.delete(id); reject(new Error("no bridge")) }
  })
}

export function respond(id: string, data: unknown) {
  const fn = waiting.get(id)
  if (fn) { waiting.delete(id); fn(data) }
}
