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
  const data = await res.json()
  if (!res.ok) throw Error(data.error || `Engine returned ${res.status}`)
  return data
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
export async function subscribe(refresh: () => void, notice: (message: string) => void) {
  let closed = false, stream: EventSource | null = null
  const connect = async () => {
    const next = await discover()
    stream?.close()
    if (closed || next.status !== 'ready') return
    stream = new EventSource(`http://127.0.0.1:${next.port}/api/events?token=${encodeURIComponent(next.token)}`)
    for (const event of ['config', 'hosts', 'surfaces', 'vault', 'we', 'power']) stream.addEventListener(event, refresh)
    stream.addEventListener('open-studio', () => { if(isTauri()) void invoke('show_window') })
    stream.addEventListener('notice', (e) => { try { notice(JSON.parse((e as MessageEvent).data).message) } catch {} })
    refresh()
  }
  const unlisten = isTauri() ? await listen<EngineInfo>('engine', async () => { await connect() }) : () => {}
  await connect()
  return () => { closed = true; stream?.close(); unlisten() }
}
