import { invoke, isTauri } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'

export type EngineInfo = { port: number; token: string; media: string; status: string; error?: string }
let info: EngineInfo | null = null
export function connection() { return info }
export async function discover(): Promise<EngineInfo> {
  if (isTauri()) info = await invoke<EngineInfo>('get_engine')
  else {
    const token = sessionStorage.getItem('livery-dev-token') || new URLSearchParams(location.hash.slice(1)).get('token') || ''
    if (token) sessionStorage.setItem('livery-dev-token', token)
    info = { port: Number(location.port) || 19430, token, media: '', status: token ? 'ready' : 'offline' }
    if (location.hash) history.replaceState(null, '', location.pathname)
  }
  return info!
}
export async function api<T = any>(path: string, method = 'GET', body?: unknown): Promise<T> {
  if (!info || info.status !== 'ready') await discover()
  if (!info || info.status !== 'ready') throw Error('The engine is starting. Try again shortly.')
  const res = await fetch(`http://127.0.0.1:${info.port}${path}`, {
    method, headers: { Authorization: `Bearer ${info.token}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(60000),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw Object.assign(Error(data.error || `Engine returned ${res.status}`), { status: res.status })
  return data
}

/** HTTP status of a failed `api` call (404 means the engine does not have that route yet). */
export const statusOf = (e: unknown) => (e && typeof e === "object" && "status" in e ? Number((e as { status: unknown }).status) : 0)
/** Outside the desktop app (dev, tests) the media key arrives with the first state snapshot. */
export function adoptMediaKey(key: unknown) {
  if (info && !info.media && typeof key === 'string' && key) info.media = key
}
export function mediaUrl(key: string) {
  return info ? `http://127.0.0.1:${info.port}/api/media/${encodeURIComponent(key)}?k=${encodeURIComponent(info.media)}` : ''
}
export async function uploadFile(file: File) {
  if (!info) await discover()
  const res = await fetch(`http://127.0.0.1:${info!.port}/api/wallpapers/upload`, {
    method: 'POST', headers: { Authorization: `Bearer ${info!.token}`, 'X-Filename': encodeURIComponent(file.name) }, body: file,
  })
  const data = await res.json()
  if (!res.ok) throw Error(data.error || 'Upload failed')
  return data.item
}
export type EngineEvents = {
  /** Config changed (Studio, the corner panel or the tray). Cheap: re-read /api/config. */
  config: () => void
  /** Anything else (apps, wallpapers, uploads, power). Re-read the full state. */
  state: () => void
  notice: (message: string) => void
}

/**
 * Live engine events over SSE. Reconnects on its own: EventSource retries a dropped stream, and when it
 * gives up (or keeps failing, e.g. the engine came back on a new port) this rediscovers the engine and
 * opens a new stream with backoff. Every (re)connect re-reads the full state so missed events never leave
 * Studio stale.
 */
export async function subscribe(on: EngineEvents) {
  let closed = false, stream: EventSource | null = null, failures = 0
  let retry: ReturnType<typeof setTimeout> | undefined
  const schedule = () => {
    clearTimeout(retry)
    if (closed) return
    const wait = Math.min(500 * 2 ** Math.min(failures, 5), 10000)
    retry = setTimeout(() => void connect(), wait)
  }
  const connect = async () => {
    clearTimeout(retry)
    if (closed) return
    let next: EngineInfo
    try { next = await discover() } catch { failures++; schedule(); return }
    stream?.close(); stream = null
    if (closed) return
    if (next.status !== 'ready') { failures++; schedule(); return }
    const es = new EventSource(`http://127.0.0.1:${next.port}/api/events?token=${encodeURIComponent(next.token)}`)
    stream = es
    es.addEventListener('config', () => on.config())
    for (const event of ['hosts', 'surfaces', 'vault', 'we', 'power']) es.addEventListener(event, () => on.state())
    es.addEventListener('open-studio', () => { if (isTauri()) void invoke('show_window') })
    es.addEventListener('notice', (e) => { try { on.notice(JSON.parse((e as MessageEvent).data).message) } catch {} })
    es.onopen = () => { failures = 0; on.config(); on.state() }
    es.onerror = () => {
      if (stream !== es) return
      failures++
      // CLOSED: the browser gave up. Three failures in a row: the port may have changed. Start over.
      if (es.readyState === EventSource.CLOSED || failures >= 3) { es.close(); stream = null; schedule() }
    }
  }
  const unlisten = isTauri() ? await listen<EngineInfo>('engine', async () => { failures = 0; await connect() }) : () => {}
  await connect()
  return () => { closed = true; clearTimeout(retry); stream?.close(); unlisten() }
}
