import { send } from "./bridge"

/**
 * Media bytes arrive from the engine as base64 chunks (CDP Runtime.evaluate) and become blob:
 * URLs, which get past host CSPs that block http://127.0.0.1.
 */
type Pending = { mime: string; parts: Uint8Array[] }
const pending = new Map<string, Pending>()
const ready = new Map<string, { url: string; blob: Blob }>()
const missing = new Set<string>()
const asked = new Set<string>()
const listeners = new Set<(key: string) => void>()

export function hasBlob(key: string) { return ready.has(key) }
export function blobUrl(key: string) { return ready.get(key)?.url }
export function isMissing(key: string) { return missing.has(key) }
export function onBlob(fn: (key: string) => void) { listeners.add(fn); return () => listeners.delete(fn) }

export function blobBegin(key: string, mime: string) { pending.set(key, { mime: String(mime || "application/octet-stream"), parts: [] }) }

export function blobChunk(key: string, b64: string) {
  const p = pending.get(key)
  if (!p) return
  const bin = atob(b64)
  const u8 = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i)
  p.parts.push(u8)
}

export function blobEnd(key: string) {
  const p = pending.get(key)
  if (!p) return
  pending.delete(key)
  const blob = new Blob(p.parts as BlobPart[], { type: p.mime })
  const prev = ready.get(key)
  if (prev) URL.revokeObjectURL(prev.url)
  ready.set(key, { url: URL.createObjectURL(blob), blob })
  missing.delete(key)
  for (const fn of listeners) { try { fn(key) } catch { /* isolate */ } }
}

export function blobMissing(key: string) { missing.add(key); asked.delete(key) }

/** Asks the engine for any keys we don't have yet. Each key is asked for once per document. */
export function need(keys: (string | undefined)[]) {
  const want = keys.filter((k): k is string => !!k && !ready.has(k) && !asked.has(k) && !pending.has(k))
  if (!want.length) return
  for (const k of want) asked.add(k)
  send({ type: "need", keys: want })
}

/** Frees one blob (a wallpaper that faded out). It is fetched again if needed later. */
export function revoke(key: string) {
  const r = ready.get(key)
  if (r) URL.revokeObjectURL(r.url)
  ready.delete(key); asked.delete(key)
}

export function revokeAll() {
  for (const { url } of ready.values()) URL.revokeObjectURL(url)
  ready.clear(); pending.clear(); asked.clear(); missing.clear()
}
