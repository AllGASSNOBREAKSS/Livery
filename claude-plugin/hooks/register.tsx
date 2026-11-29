// Livery for Claude Desktop: paints Claude's Code tab with Livery's current theme and wallpaper through Claude
// Code's official theme API ($.theme.set), which the desktop app draws itself. No app files, extensions or debug
// flags are involved. Built on the official route of Prism Themes (MIT, see LICENSE-prism-themes).
//
// Livery's engine writes %APPDATA%\Livery\claude-look.json whenever anything changes (theme, wallpaper, blur, dim).
// This plugin checks its modified time every 700 ms and applies it, so Claude follows Livery in under a second.
// Livery's corner panel for Claude is Livery's own small window over Claude's corner, not part of this plugin.
//
// The wallpaper: `key` is the picture coded by Prism's keyframe codec (1280 x 760, drawn by live-key.ts on the GPU);
// `svg` is a colour-grid version, shown while the picture is being prepared, when blur is high, or when Claude runs
// no shader.
import type { EngineInterface, Register } from 'claude-code'

import { officialPalette } from '../core/colors'
import type { Theme } from '../core/colors'
import { makeColors } from './make-colors.js'

const P = 'livery-claude'
const POLL_MS = 700
/** Above this blur (px) the colour grid looks the same as the picture and costs no GPU. */
const SHARP_BELOW = 6

type Glass = { blur: number; tint: string; opacity: number } | false
type LiveryLook = {
  enabled: boolean
  version: string
  theme: { id: string; name: string; bg: string; text: string; accent: string }
  scheme?: 'light' | 'dark'
  glass: Glass
  svg?: string
  key?: string
  ui?: { blur: number; dim: number }
}

type Answer = { isDrawn: boolean; reason?: string }
type Calls = { theme: { set: (a: unknown) => Promise<Answer>; clear: () => Promise<unknown> }; ui: { backdrop: (a: unknown) => Promise<Answer> } }

let look: LiveryLook | undefined
let stamp = 0
let shape: 'scene' | 'nested' | 'older' | undefined
let colorsTaken: boolean | undefined
type Stopper = { stop?: () => void } | (() => void)
let timer: Stopper | undefined
let applied = ''
/** Bumped to draw the picture again a few seconds after it is set: Desktop's first draw can come before its shader. */
let redraw = 0
let redrawFor = ''

const older = (err: unknown) => err instanceof TypeError || /does not know the attribute|is not a function/i.test(String((err as Error)?.message ?? err))
const sharp = (l: LiveryLook) => !!l.key && (l.ui?.blur ?? 0) < SHARP_BELOW
const sceneOf = (l: LiveryLook) => `livery-${l.version}-${sharp(l) ? `k${redraw}` : 'g'}`.replace(/[^\w-]/g, '-').slice(0, 64)
/** The picture's markup changes with each redraw, since Desktop makes a new shader player only for new markup. */
const keySource = (src: string) => (redraw ? src.replace(/<\/svg>\s*$/, `<g id="r${redraw}"/></svg>`) : src)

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
    await $.fs.write(`${await dataDir($)}\\claude-status.json`, JSON.stringify({ at: new Date().toISOString(), engine, shape, colorsTaken, version: look?.version, sharp: look ? sharp(look) : false, redraw, ...state }))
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
  const scene = l.svg || l.key ? sceneOf(l) : undefined
  if ((scene ?? l.version) === applied) return
  let colors = colorsTaken === false ? undefined : colorsFor(l)
  if (!shape || shape === 'scene') {
    for (;;) {
      try {
        const res = await ($ as unknown as Calls).theme.set({ ...(scene ? { backdrop: { scene, glass: l.glass } } : {}), ...(colors ? { colors } : {}), ...(l.scheme ? { overrideColorScheme: l.scheme } : {}) })
        void status($, { applied: true, isDrawn: res?.isDrawn, reason: (res as { reason?: string } | undefined)?.reason, colors: !!colors })
        shape = 'scene'
        if (colors) colorsTaken = true
        applied = scene ?? l.version
        afterSharp($, l)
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
  applied = scene
}

/** Once per new picture: draw it again 4 s later, so a shader that was not ready at the first draw gets its turn. */
function afterSharp($: EngineInterface, l: LiveryLook) {
  if (!sharp(l) || redrawFor === l.version) return
  redrawFor = l.version
  $.clock.after(4000, () => {
    if (look?.version !== l.version) return
    redraw += 1
    void apply($).catch(() => undefined)
  })
}

async function refresh($: EngineInterface) {
  if (!(await load($))) return
  await apply($).catch((err) => status($, { applied: false, error: String((err as Error)?.message ?? err).slice(0, 300) }))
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

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const out = await next(e)
    stamp = 0
    applied = ''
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

  on('ui.render', { component: 'Backdrop' }, async ($, e, next) => {
    ensureTimer($)
    const l = look
    if ((e.props as { plugin?: unknown }).plugin !== P || !l || !(l.svg || l.key)) return next(e)
    const els = $.ui.resolve(e)
    if (!('Svg' in els)) return next(e)
    const { Svg } = els
    if (sharp(l) && 'Shader' in els) {
      const { Shader } = els
      const dim = Math.max(0, Math.min(1, (l.ui?.dim ?? 0) / 100))
      return (
        <Shader module="./live-key.ts" values={{ debug: 0, hold: 1, dim }}>
          <Svg source={keySource(l.key!)} alt="Your Livery wallpaper" />
        </Shader>
      )
    }
    return l.svg ? <Svg source={l.svg} alt="Your Livery wallpaper" /> : next(e)
  })
}
