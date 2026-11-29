// Livery for Claude Desktop: paints Claude's Code tab with Livery's current theme and wallpaper through Claude
// Code's official theme API ($.theme.set), which the desktop app draws itself. No app files, extensions or debug
// flags are involved. Built on the official route of Prism Themes (MIT, see LICENSE-prism-themes).
//
// Livery's engine writes %APPDATA%\Livery\claude-look.json whenever the theme or wallpaper changes. This plugin reads
// it at session start and every 2 seconds (a cheap mtime check), so a change made in Livery shows up within moments.
//
// The official backdrop takes an SVG without images, data: or base64, so the wallpaper arrives as a small colour
// mosaic that the SVG blurs into a soft version of the picture.
import type { EngineInterface, Register } from 'claude-code'

import { officialPalette } from '../core/colors'
import type { Theme } from '../core/colors'
import { makeColors } from './make-colors.js'

const P = 'livery-claude'
const POLL_MS = 2000

type Glass = { blur: number; tint: string; opacity: number } | false
type LiveryLook = {
  enabled: boolean
  version: string
  theme: { id: string; name: string; bg: string; text: string; accent: string }
  scheme?: 'light' | 'dark'
  glass: Glass
  svg?: string
}

type Answer = { isDrawn: boolean; reason?: string }
type Calls = { theme: { set: (a: unknown) => Promise<Answer>; clear: () => Promise<unknown> }; ui: { backdrop: (a: unknown) => Promise<Answer> } }

let look: LiveryLook | undefined
let stamp = 0
let shape: 'scene' | 'nested' | 'older' | undefined
let colorsTaken: boolean | undefined
let timer: { stop?: () => void } | (() => void) | undefined
let applied = ''

const older = (err: unknown) => err instanceof TypeError || /does not know the attribute|is not a function/i.test(String((err as Error)?.message ?? err))
const sceneOf = (l: LiveryLook) => `livery-${l.version}`.replace(/[^\w-]/g, '-').slice(0, 64)

async function lookPath($: EngineInterface) {
  const appData = await $.env.get('APPDATA')
  return appData ? `${appData}\\Livery\\claude-look.json` : `${await $.env.get('HOME')}/.livery/claude-look.json`
}

/** Reads the look file when it changed. True when there is something new to apply. */
async function load($: EngineInterface): Promise<boolean> {
  try {
    const file = await lookPath($)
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
  const out = officialPalette(t, makeColors)
  return out.theme
}

/** Sets colours and backdrop in one call, newest API shape first, falling back for older Claude Code builds. */
async function apply($: EngineInterface) {

  const l = look
  if (!l || !l.enabled) {
    if (applied) await ($ as unknown as Calls).theme.clear().catch(() => ($ as unknown as Calls).ui.backdrop(undefined).catch(() => undefined))
    applied = ''
    return
  }
  const key = JSON.stringify([l.version, l.theme, l.glass, l.scheme])
  if (key === applied) return
  const scene = l.svg ? sceneOf(l) : undefined
  let colors = colorsTaken === false ? undefined : colorsFor(l)
  if (!shape || shape === 'scene') {
    for (;;) {
      try {
        const res = await $.theme.set({ ...(scene ? { backdrop: { scene, glass: l.glass } } : {}), ...(colors ? { colors } : {}), ...(l.scheme ? { overrideColorScheme: l.scheme } : {}) })
        void status($, { applied: true, isDrawn: res?.isDrawn, reason: (res as { reason?: string } | undefined)?.reason, colors: !!colors })
        shape = 'scene'
        if (colors) colorsTaken = true
        applied = key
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
  applied = key
}

/** Leaves %APPDATA%\Livery\claude-status.json so Livery can tell whether Claude drew the look, and why not. */
async function status($: EngineInterface, state: Record<string, unknown>) {
  try {
    const appData = await $.env.get('APPDATA')
    if (!appData) return
    let engine = ''
    try { engine = ((await ($ as unknown as { session: { version: () => Promise<{ version?: string }> } }).session.version())?.version) || '' } catch { /* older engine */ }
    await $.fs.write(`${appData}\\Livery\\claude-status.json`, JSON.stringify({ at: new Date().toISOString(), engine, shape, colorsTaken, version: look?.version, ...state }))
  } catch { /* status is best effort */ }
}

async function refresh($: EngineInterface) {
  if (await load($)) await apply($).catch((err) => status($, { applied: false, error: String((err as Error)?.message ?? err).slice(0, 300) }))
}

function stopTimer() {
  if (typeof timer === 'function') timer()
  else timer?.stop?.()
  timer = undefined
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const out = await next(e)
    stamp = 0
    applied = ''
    await refresh($)
    stopTimer()
    timer = $.clock.every(POLL_MS, () => void refresh($)) as typeof timer
    return out
  })

  on('session.attach', async ($, e, next) => {
    const out = await next(e)
    applied = ''
    await apply($).catch(() => undefined)
    return out
  })

  on('session.end', async ($, e, next) => {
    stopTimer()
    return next(e)
  })

  on('ui.render', { component: 'Backdrop' }, async ($, e, next) => {
    if ((e.props as { plugin?: unknown }).plugin !== P || !look?.svg) return next(e)
    const els = $.ui.resolve(e)
    if (!('Svg' in els)) return next(e)
    const { Svg } = els
    return <Svg source={look.svg} alt="Your Livery wallpaper" />
  })
}
