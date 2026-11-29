// Livery for Claude Desktop: paints Claude's Code tab with Livery's current theme and wallpaper through Claude
// Code's official theme API ($.theme.set), which the desktop app draws itself. No app files, extensions or debug
// flags are involved. Built on the official route of Prism Themes (MIT, see LICENSE-prism-themes).
//
// Livery's engine writes %APPDATA%\Livery\claude-look.json whenever anything changes (theme, wallpaper, blur, dim).
// This plugin checks its modified time every 700 ms and applies it, so Claude follows Livery in under a second.
//
// The Livery panel lives in the band above the prompt (Claude's plugin UI has no free-floating corner): a Livery
// button opens themes, wallpapers, blur, dim and the wallpaper switch. A press writes
// %APPDATA%\Livery\claude-cmd.json; Livery applies it everywhere (Studio, the other apps' corner panels and Claude).
import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import { officialPalette } from '../core/colors'
import type { Theme } from '../core/colors'
import { makeColors } from './make-colors.js'

const P = 'livery-claude'
const POLL_MS = 700
const PAGE = 8

type Glass = { blur: number; tint: string; opacity: number } | false
type Item = { id: string; name: string }
type LiveryLook = {
  enabled: boolean
  version: string
  theme: { id: string; name: string; bg: string; text: string; accent: string }
  scheme?: 'light' | 'dark'
  glass: Glass
  svg?: string
  ui?: {
    themeId: string
    wallpaper: string
    backdrop: boolean
    blur: number
    dim: number
    themes: Item[]
    wallpapers: Item[]
  }
}
type Patch = Partial<{ themeId: string; wallpaper: string; backdrop: boolean; blur: number; dim: number }>

type Answer = { isDrawn: boolean; reason?: string }
type Calls = { theme: { set: (a: unknown) => Promise<Answer>; clear: () => Promise<unknown> }; ui: { backdrop: (a: unknown) => Promise<Answer> } }

const isOpen = atom({ plugin: 'livery-claude', key: 'isOpen' } as const, false)
const page = atom({ plugin: 'livery-claude', key: 'page' } as const, 0)
const rev = atom({ plugin: 'livery-claude', key: 'rev' } as const, '')

let look: LiveryLook | undefined
let stamp = 0
let shape: 'scene' | 'nested' | 'older' | undefined
let colorsTaken: boolean | undefined
type Stopper = { stop?: () => void } | (() => void)
let timer: Stopper | undefined
let applied = ''
let sent = 0

const older = (err: unknown) => err instanceof TypeError || /does not know the attribute|is not a function/i.test(String((err as Error)?.message ?? err))
const sceneOf = (l: LiveryLook) => `livery-${l.version}`.replace(/[^\w-]/g, '-').slice(0, 64)

async function dataDir($: EngineInterface) {
  const appData = await $.env.get('APPDATA')
  return appData ? `${appData}\\Livery` : `${await $.env.get('HOME')}/.livery`
}

/** Reads the look file when it changed. True when there is something new to apply. */
async function load($: EngineInterface): Promise<boolean> {
  try {
    const file = `${await dataDir($)}\\claude-look.json`
    if (!(await $.fs.exists(file))) return false
    const m = (await $.fs.stat(file)).mtimeMs || 1
    if (m === stamp) return false
    stamp = m
    look = JSON.parse(String(await $.fs.read(file)).replace(/^﻿/, '')) as LiveryLook
    return true
  } catch {
    return false
  }
}

function colorsFor(l: LiveryLook) {
  const t: Theme = { id: l.theme.id, name: l.theme.name, palette: { bg: l.theme.bg, text: l.theme.text, accent: l.theme.accent } }
  return officialPalette(t, makeColors).theme
}

/** Leaves %APPDATA%\Livery\claude-status.json so Livery can tell whether Claude drew the look, and why not. */
async function status($: EngineInterface, state: Record<string, unknown>) {
  try {
    let engine = ''
    try { engine = ((await ($ as unknown as { session: { version: () => Promise<{ version?: string }> } }).session.version())?.version) || '' } catch { /* older engine */ }
    await $.fs.write(`${await dataDir($)}\\claude-status.json`, JSON.stringify({ at: new Date().toISOString(), engine, shape, colorsTaken, version: look?.version, ...state }))
  } catch { /* status is best effort */ }
}

/** Sets colours and backdrop in one call, newest API shape first, falling back for older Claude Code builds. */
async function apply($: EngineInterface) {
  const l = look
  if (!l || !l.enabled) {
    if (applied) await ($ as unknown as Calls).theme.clear().catch(() => ($ as unknown as Calls).ui.backdrop(undefined).catch(() => undefined))
    applied = ''
    return
  }
  if (l.version === applied) return
  const scene = l.svg ? sceneOf(l) : undefined
  let colors = colorsTaken === false ? undefined : colorsFor(l)
  if (!shape || shape === 'scene') {
    for (;;) {
      try {
        const res = await ($ as unknown as Calls).theme.set({ ...(scene ? { backdrop: { scene, glass: l.glass } } : {}), ...(colors ? { colors } : {}), ...(l.scheme ? { overrideColorScheme: l.scheme } : {}) })
        void status($, { applied: true, isDrawn: res?.isDrawn, reason: (res as { reason?: string } | undefined)?.reason, colors: !!colors })
        shape = 'scene'
        if (colors) colorsTaken = true
        applied = l.version
        return
      } catch (err) {
        if (colors && older(err)) { colorsTaken = false; colors = undefined; continue }
        if (!older(err)) throw err
        break
      }
    }
  }
  if (!scene) return
  try {
    await ($ as unknown as Calls).theme.set({ backdrop: { id: scene, glass: l.glass, ...(l.scheme ? { colorScheme: l.scheme } : {}) } })
    shape = 'nested'
  } catch (err) {
    if (!older(err)) throw err
    await ($ as unknown as Calls).ui.backdrop({ id: scene, glass: l.glass })
    shape = 'older'
  }
  applied = l.version
}

async function refresh($: EngineInterface) {
  if (!(await load($))) return
  await update($, rev, () => look?.version ?? '').catch(() => undefined)
  await apply($).catch((err) => status($, { applied: false, error: String((err as Error)?.message ?? err).slice(0, 300) }))
}

/** Asks Livery to change a setting; Livery applies it everywhere and writes the new look back within a moment. */
async function send($: EngineInterface, patch: Patch) {
  sent += 1
  try {
    await $.fs.write(`${await dataDir($)}\\claude-cmd.json`, JSON.stringify({ n: `${Date.now()}-${sent}`, patch }))
  } catch {
    $.ui.toast("Livery isn't running. Open Livery to change the look.")
    return
  }
  // Show the choice at once; the look file confirms it.
  if (look?.ui) look = { ...look, ui: { ...look.ui, ...patch } }
  await update($, rev, () => `pending-${sent}`)
}

/** Keeps the poll running: a plugin reload (Livery updated it) loads a fresh module without a new session.start. */
function ensureTimer($: EngineInterface) {
  if (timer) return
  timer = $.clock.every(POLL_MS, () => void refresh($)) as unknown as Stopper
  void refresh($)
}

function stopTimer() {
  if (typeof timer === 'function') timer()
  else timer?.stop?.()
  timer = undefined
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const out = await next(e)
    await $.command.register({ name: 'livery', description: 'Livery: open the Livery panel (themes, wallpapers, blur, dim)' }).catch(() => undefined)
    stamp = 0
    applied = ''
    await refresh($)
    stopTimer()
    ensureTimer($)
    return out
  })

  on('session.attach', async ($, e, next) => {
    const out = await next(e)
    applied = ''
    ensureTimer($)
    await apply($).catch(() => undefined)
    return out
  })

  on('session.end', async ($, e, next) => {
    stopTimer()
    return next(e)
  })

  on('command.run', { command: 'livery' }, async ($) => {
    const open = await update($, isOpen, o => !o)
    return { text: open ? 'Livery panel opened above the prompt.' : 'Livery panel closed.' }
  })

  on('ui.render', { component: 'Backdrop' }, async ($, e, next) => {
    if ((e.props as { plugin?: unknown }).plugin !== P || !look?.svg) return next(e)
    const els = $.ui.resolve(e)
    if (!('Svg' in els)) return next(e)
    const { Svg } = els
    return <Svg source={look.svg} alt="Your Livery wallpaper" />
  })

  // The Livery panel: a small Livery button above the prompt; pressed, it opens the full panel.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    ensureTimer($)
    if ((e.props as { hasSurvey?: unknown }).hasSurvey) return next(e)
    const u = look?.ui
    if (!u) return next(e)
    await read($, rev)
    const { Box, Text, Button } = $.ui.resolve(e)
    const open = await read($, isOpen)
    const themeName = u.themes.find(t => t.id === u.themeId)?.name ?? look?.theme.name ?? ''
    const wallName = !u.backdrop ? 'off' : u.wallpaper === 'theme' ? "theme's own" : u.wallpapers.find(w => w.id === u.wallpaper)?.name ?? u.wallpaper
    if (!open) {
      return (
        <Box flexDirection="row" justifyContent="flex-end" paddingX={1}>
          <Button key="lv-open" label={`◐ Livery · ${themeName}`} dimColor onPress={() => update($, isOpen, () => true)} />
        </Box>
      )
    }
    const pages = Math.max(1, Math.ceil(u.wallpapers.length / PAGE))
    const pg = clamp(await read($, page), 0, pages - 1)
    const walls = u.wallpapers.slice(pg * PAGE, pg * PAGE + PAGE)
    return (
      <Box flexDirection="column" gap={1} paddingX={1}>
        <Box flexDirection="row" alignItems="center" justifyContent="space-between">
          <Text>
            <Text weight="semibold">Livery</Text>
            <Text dimColor>{`  ·  ${themeName}  ·  wallpaper ${wallName}`}</Text>
          </Text>
          <Button key="lv-close" role="dismiss" label="Close" onPress={() => update($, isOpen, () => false)} />
        </Box>
        <Box flexDirection="row" flexWrap="wrap" gap={1} alignItems="center">
          <Text dimColor>{`Blur ${u.blur}px`}</Text>
          <Button key="lv-b-" label="−" dimColor onPress={() => send($, { blur: clamp(u.blur - 4, 0, 40) })} />
          <Button key="lv-b+" label="+" dimColor onPress={() => send($, { blur: clamp(u.blur + 4, 0, 40) })} />
          <Text dimColor>{`   Dim ${u.dim}%`}</Text>
          <Button key="lv-d-" label="−" dimColor onPress={() => send($, { dim: clamp(u.dim - 5, 0, 80) })} />
          <Button key="lv-d+" label="+" dimColor onPress={() => send($, { dim: clamp(u.dim + 5, 0, 80) })} />
          <Text dimColor>{'   '}</Text>
          <Button key="lv-bd" label={u.backdrop ? 'Wallpaper on' : 'Wallpaper off'} dimColor={!u.backdrop}
            onPress={() => send($, { backdrop: !u.backdrop })} />
        </Box>
        <Box flexDirection="column">
          <Text dimColor>Themes</Text>
          <Box flexDirection="row" flexWrap="wrap" gap={1}>
            {u.themes.map(t => (
              <Button key={`lv-t-${t.id}`} label={t.id === u.themeId ? `✓ ${t.name}` : t.name} dimColor={t.id !== u.themeId}
                onPress={() => send($, { themeId: t.id })} />
            ))}
          </Box>
        </Box>
        <Box flexDirection="column">
          <Text dimColor>{`Wallpapers (${u.wallpapers.length})  ·  page ${pg + 1} of ${pages}`}</Text>
          <Box flexDirection="row" flexWrap="wrap" gap={1}>
            <Button key="lv-w-theme" label={u.backdrop && u.wallpaper === 'theme' ? "✓ Theme's own" : "Theme's own"} dimColor={!(u.backdrop && u.wallpaper === 'theme')}
              onPress={() => send($, { wallpaper: 'theme', backdrop: true })} />
            {walls.map(w => (
              <Button key={`lv-w-${w.id}`} label={u.backdrop && w.id === u.wallpaper ? `✓ ${w.name}` : w.name} dimColor={!(u.backdrop && w.id === u.wallpaper)}
                onPress={() => send($, { wallpaper: w.id, backdrop: true })} />
            ))}
          </Box>
          {pages > 1 ? (
            <Box flexDirection="row" gap={1}>
              <Button key="lv-prev" label="‹ Prev" dimColor onPress={() => update($, page, p => (p - 1 + pages) % pages)} />
              <Button key="lv-next" label="Next ›" dimColor onPress={() => update($, page, p => (p + 1) % pages)} />
            </Box>
          ) : null}
        </Box>
      </Box>
    )
  })
}
