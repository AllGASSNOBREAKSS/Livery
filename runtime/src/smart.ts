import { ROLES, type Role } from "./types"

/**
 * Smart Mode: tags the real surfaces of any dashboard with data-livery-role so the theme CSS can
 * target roles instead of broad selectors.
 *
 * - Known surfaces come from per-platform hints (instant, precise).
 * - Everything else is classified from layout: elementsFromPoint stacks on a sparse grid give the big
 *   containers cheaply; composers are found from their editable; search boxes from their input.
 * - Work runs in idle slices of at most 8 ms and yields when over.
 * - One MutationObserver, debounced to 500 ms, re-examines only added subtrees.
 * - A per-host+build cache of selectors tags known surfaces before the first scan finishes.
 */
const ATTR = "data-livery-role"
const BLUR = "data-livery-blur"
const SKIP = "pre, code, canvas, video, iframe, .xterm, .monaco-editor .view-lines, svg, #livery-wallpaper, #livery-fx, #livery-panel-host"
const BLUR_CAP = 3
let panelOpen = false
export function reservePanelBlur(open: boolean) { panelOpen = open; report() }
const SLICE_MS = 8
const UPSELL_RE = /upgrade|go pro|get plus|try .* free|get pro|subscribe now/i
const DISCLAIMER_RE = /can make mistakes/i
const SEARCH_RE = /search|ask|find/i
const CONTENT = "[data-message-author-role], .prose, .markdown, article, [data-livery-role='bubble-ai'], [data-livery-role='bubble-user'], pre, code"

type Ctx = { hints: Partial<Record<Role, string[]>>; smart: boolean; blur: boolean; platform: string; onReport: (counts: Record<string, number>, blur: number) => void }

let ctx: Ctx | null = null
let observer: MutationObserver | null = null
let queue: Element[] = []
let fullPending = false
let debounce = 0
let idleHandle = 0
let tagged = new Set<Element>()
let lastReport = ""

const ric: (cb: (d: { timeRemaining(): number }) => void) => number =
  (globalThis as any).requestIdleCallback?.bind(globalThis) ?? ((cb: any) => setTimeout(() => cb({ timeRemaining: () => SLICE_MS }), 300) as unknown as number)
const cic: (h: number) => void = (globalThis as any).cancelIdleCallback?.bind(globalThis) ?? ((h: number) => clearTimeout(h))

function skipped(el: Element) {
  try { return el.matches(SKIP) || !!el.closest(SKIP) } catch { return true }
}

function tag(el: Element, role: Role) {
  if (!el || el === document.documentElement || skipped(el)) return false
  const cur = el.getAttribute(ATTR)
  if (cur === role) { tagged.add(el); return true }
  // Precise roles win over the generic "make clear" role.
  if (cur && cur !== "app-bg" && role === "app-bg") return false
  el.setAttribute(ATTR, role)
  tagged.add(el)
  return true
}

function alphaOf(color: string) {
  if (!color || color === "transparent") return 0
  const m = /rgba?\(([^)]+)\)/.exec(color)
  if (!m) return 1
  const parts = m[1].split(/[ ,/]+/).filter(Boolean)
  return parts.length >= 4 ? Number(parts[3]) : 1
}

function isOpaque(cs: CSSStyleDeclaration, min = 0.9) {
  return alphaOf(cs.backgroundColor) >= min || (cs.backgroundImage !== "none" && !cs.backgroundImage.startsWith("url("))
}

function hasLinks(el: Element) {
  return !!el.querySelector("a, nav, [role=navigation], [role=link], li button")
}

// ---------- hints ----------

function applyHints(root: ParentNode) {
  if (!ctx) return
  for (const role of ROLES) {
    const sels = ctx.hints[role]
    if (!sels?.length) continue
    for (const sel of sels) {
      let list: NodeListOf<Element>
      try { list = root.querySelectorAll(sel) } catch { continue }
      for (const el of list) {
        if (role === "app-bg") {
          const cs = getComputedStyle(el)
          if (!isOpaque(cs, 0.05)) continue
        }
        tag(el, role)
      }
      if (root instanceof Element) { try { if (root.matches(sel)) tag(root, role) } catch { /* bad selector */ } }
    }
  }
}

// ---------- layout heuristics ----------

function stackAt(x: number, y: number) {
  try { return document.elementsFromPoint(x, y) } catch { return [] }
}

function classifyStacks() {
  const W = innerWidth, H = innerHeight
  const area = W * H
  const seen = new Set<Element>()
  const cols = [0.06, 0.18, 0.5, 0.82, 0.95], rows = [0.12, 0.45, 0.8]
  for (const fx of cols) for (const fy of rows) for (const el of stackAt(W * fx, H * fy)) seen.add(el)
  for (const el of seen) {
    if (el === document.documentElement || el === document.body || skipped(el)) continue
    const r = el.getBoundingClientRect()
    if (r.width < 40 || r.height < 40) continue
    const cs = getComputedStyle(el)
    const cover = (r.width * r.height) / area
    const fullHeight = r.height >= H * 0.8
    // sidebar: full-height column on the left or right edge with navigation
    if (fullHeight && r.width >= 160 && r.width <= 420 && (r.left <= 8 || r.right >= W - 8) && hasLinks(el) && !el.querySelector("textarea, [contenteditable=true]")) {
      if (isOpaque(cs, 0.05) || el.matches("nav, aside")) { tag(el, "sidebar"); continue }
    }
    // task panel: right column, scrollable (Codex / ChatGPT output panel)
    if (r.height >= H * 0.5 && r.width >= 260 && r.width <= 700 && r.right >= W - 12 && r.left > W * 0.35 && !el.querySelector("nav")) {
      const scroll = /(auto|scroll)/.test(cs.overflowY) || !!el.querySelector("[style*=overflow], .overflow-y-auto, .overflow-auto")
      if (scroll && isOpaque(cs, 0.05)) { tag(el, "task-panel"); continue }
    }
    // header: thin bar along the top
    if (r.top <= 4 && r.height >= 32 && r.height <= 80 && r.width >= W * 0.4 && isOpaque(cs, 0.05) && !el.getAttribute(ATTR)) { tag(el, "header"); continue }
    // chat column: centred, max-width bound
    const mw = parseFloat(cs.maxWidth)
    if (mw >= 480 && mw <= 1200 && r.width < W * 0.92 && Math.abs((r.left - 0) - (W - r.right)) < 60 && r.height > H * 0.3 && !el.getAttribute(ATTR)) {
      tag(el, "chat-column")
      continue
    }
    // app-bg: big opaque container
    if (cover > 0.6 && isOpaque(cs)) { tag(el, "app-bg"); continue }
    // smaller opaque layers stacked inside big regions also get cleared so glass reaches everything
    if ((r.width >= W * 0.5 || r.height >= H * 0.5) && isOpaque(cs, 0.85) && !el.getAttribute(ATTR)) tag(el, "app-bg")
  }
}

function climbContainer(el: Element, levels: number, minWidth: number): Element | null {
  let cur: Element | null = el
  for (let i = 0; i < levels && cur && cur !== document.body; i++) {
    const cs = getComputedStyle(cur)
    const r = cur.getBoundingClientRect()
    const framed = alphaOf(cs.backgroundColor) > 0.02 || cs.borderTopWidth !== "0px" || cs.boxShadow !== "none"
    if (framed && r.width >= minWidth && cur !== el) return cur
    cur = cur.parentElement
  }
  return null
}

function findComposers(root: ParentNode) {
  const H = innerHeight
  const eds = root.querySelectorAll("textarea, [contenteditable=true], #prompt-textarea")
  for (const ed of eds) {
    if (skipped(ed) || ed.closest(`[${ATTR}="composer"]`)) continue
    const r = ed.getBoundingClientRect()
    if (r.width < 120 || r.top < H * 0.45) continue
    const box = ed.closest("form, [class*=composer], [class*=Composer], fieldset")
    const target = box && box.getBoundingClientRect().width < innerWidth * 0.98 ? climbContainer(ed, 7, 280) ?? box : climbContainer(ed, 7, 280)
    if (target) tag(target, "composer")
  }
}

function findSearch(root: ParentNode) {
  const inputs = root.querySelectorAll("input[type=search], [role=searchbox], input[placeholder]")
  for (const inp of inputs) {
    if (skipped(inp) || inp.closest(`[${ATTR}="composer"]`)) continue
    if (!(inp.matches("input[type=search], [role=searchbox]") || SEARCH_RE.test(inp.getAttribute("placeholder") || ""))) continue
    const r = inp.getBoundingClientRect()
    if (r.width < 60) continue
    tag(climbContainer(inp, 3, 100) ?? inp, "search")
  }
}

function findOverlays(root: ParentNode) {
  for (const el of root.querySelectorAll("[role=dialog], [aria-modal=true]")) tag(el, "modal")
  for (const el of root.querySelectorAll("[role=menu], [role=listbox], [data-radix-popper-content-wrapper] > *")) tag(el, "menu")
}

function findText(root: Node) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  let n: Node | null
  let budget = 4000
  while ((n = walker.nextNode()) && budget-- > 0) {
    const text = n.nodeValue || ""
    if (text.length < 6 || text.length > 140) continue
    const el = n.parentElement
    if (!el || el.closest(CONTENT) || skipped(el)) continue
    if (DISCLAIMER_RE.test(text)) { tag(el.closest("div, p, span") ?? el, "disclaimer"); continue }
    if (UPSELL_RE.test(text)) {
      const btn = el.closest("a, button, [role=button]")
      const inChrome = el.closest(`nav, aside, header, [${ATTR}="sidebar"], [${ATTR}="header"]`)
      if (btn && (btn.textContent || "").length < 80) tag(btn, "upsell")
      else if (inChrome && (el.textContent || "").length < 80) tag(el, "upsell")
    }
  }
}

// ---------- blur budget ----------

/** At most three blurred surfaces, never nested inside each other. */
function assignBlur() {
  for (const el of document.querySelectorAll(`[${BLUR}]`)) el.removeAttribute(BLUR)
  if (!ctx?.blur) return 0
  const pick: Element[] = []
  const order: Role[] = ["composer", "sidebar", "task-panel"]
  for (const role of order) {
    const els = [...document.querySelectorAll(`[${ATTR}="${role}"]`)]
      .filter((e) => (e as HTMLElement).offsetParent !== null || getComputedStyle(e).position === "fixed")
      .sort((a, b) => area(b) - area(a))
    for (const el of els) {
      if (pick.length >= BLUR_CAP - (panelOpen ? 1 : 0)) break
      if (pick.some((p) => p.contains(el) || el.contains(p))) continue
      pick.push(el)
      break
    }
  }
  for (const el of pick) el.setAttribute(BLUR, "1")
  return pick.length
}

function area(el: Element) { const r = el.getBoundingClientRect(); return r.width * r.height }

// ---------- cache ----------

function cacheKey() {
  const scripts = [...document.scripts].map((s) => s.src.replace(/[?#].*$/, "")).filter(Boolean).slice(0, 12).join("|")
  let h = 0
  for (let i = 0; i < scripts.length; i++) h = (h * 31 + scripts.charCodeAt(i)) | 0
  return `livery:roles:${location.host || location.protocol}:${(h >>> 0).toString(36)}`
}

function stableSelector(el: Element): string | null {
  const tagName = el.tagName.toLowerCase()
  if (el.id && /^[a-z][\w-]{1,40}$/i.test(el.id) && !/\d{3,}/.test(el.id)) return `#${CSS.escape(el.id)}`
  const classes = [...el.classList].filter((c) => /^[a-z][\w-]{2,40}$/i.test(c) && !/\d{2,}|__|^css-|^sc-/.test(c)).slice(0, 2)
  if (!classes.length) return null
  const sel = `${tagName}.${classes.map((c) => CSS.escape(c)).join(".")}`
  try { return document.querySelectorAll(sel).length <= 3 ? sel : null } catch { return null }
}

function saveCache() {
  try {
    const out: Record<string, string[]> = {}
    for (const el of tagged) {
      const role = el.getAttribute(ATTR)
      if (!role || !el.isConnected) continue
      const sel = stableSelector(el)
      if (!sel) continue
      ;(out[role] ||= []).includes(sel) || out[role].push(sel)
    }
    localStorage.setItem(cacheKey(), JSON.stringify(out))
  } catch { /* storage blocked */ }
}

function loadCache() {
  try {
    const raw = localStorage.getItem(cacheKey())
    if (!raw) return
    const data = JSON.parse(raw) as Record<string, string[]>
    for (const role of Object.keys(data)) {
      if (!ROLES.includes(role as Role)) continue
      for (const sel of data[role].slice(0, 12)) {
        try { for (const el of document.querySelectorAll(sel)) tag(el, role as Role) } catch { /* stale */ }
      }
    }
  } catch { /* ignore */ }
}

// ---------- scheduling ----------

function report() {
  if (!ctx) return
  const counts: Record<string, number> = {}
  let total = 0
  for (const el of tagged) {
    if (!el.isConnected) { tagged.delete(el); continue }
    const r = el.getAttribute(ATTR)
    if (!r) continue
    counts[r] = (counts[r] || 0) + 1
    total++
  }
  counts.total = total
  const blur = assignBlur()
  const sig = JSON.stringify(counts) + blur
  if (sig !== lastReport) { lastReport = sig; ctx.onReport(counts, blur) }
}

type Step = () => void

function runSteps(steps: Step[], done: () => void) {
  const tick = (deadline: { timeRemaining(): number }) => {
    idleHandle = 0
    const start = performance.now()
    while (steps.length) {
      const s = steps.shift()!
      try { s() } catch { /* never throw into the host */ }
      if (performance.now() - start > SLICE_MS || deadline.timeRemaining() <= 1) break
    }
    if (steps.length) idleHandle = ric(tick)
    else done()
  }
  idleHandle = ric(tick)
}

function fullScan() {
  if (!ctx) return
  if (document.hidden) {
    // Hints need no layout, so a hidden window is still themed the moment it's shown.
    fullPending = true
    try { applyHints(document) } catch { /* ignore */ }
    report()
    return
  }
  fullPending = false
  const steps: Step[] = [() => applyHints(document)]
  if (ctx.smart) steps.push(classifyStacks, () => findComposers(document), () => findSearch(document), () => findOverlays(document), () => findText(document.body))
  runSteps(steps, () => { report(); saveCache() })
}

function incrementalScan() {
  if (!ctx) return
  const roots = queue.filter((n) => n.isConnected)
  queue = []
  if (!roots.length) return
  const big = roots.some((r) => { const b = r.getBoundingClientRect(); return b.width * b.height > innerWidth * innerHeight * 0.3 })
  if (big) { fullScan(); return }
  const steps: Step[] = []
  for (const r of roots.slice(0, 40)) {
    steps.push(() => applyHints(r))
    if (ctx.smart) steps.push(() => findComposers(r), () => findSearch(r), () => findOverlays(r), () => findText(r))
  }
  runSteps(steps, report)
}

function onMutations(muts: MutationRecord[]) {
  for (const m of muts) {
    for (const n of m.addedNodes) {
      if (n.nodeType !== 1) continue
      const el = n as Element
      if (el.id?.startsWith("livery-")) continue
      queue.push(el)
    }
  }
  if (!queue.length) return
  if (queue.length > 400) queue = queue.slice(-400)
  clearTimeout(debounce)
  debounce = setTimeout(() => { if (idleHandle) return; incrementalScan() }, 500) as unknown as number
}

function observe() {
  if (observer || !document.body) return
  observer = new MutationObserver(onMutations)
  observer.observe(document.body, { childList: true, subtree: true })
}

function unobserve() {
  observer?.disconnect()
  observer = null
  clearTimeout(debounce)
  queue = []
}

function onVisibility() {
  if (document.hidden) { unobserve(); if (idleHandle) { cic(idleHandle); idleHandle = 0 } }
  else { observe(); if (fullPending) fullScan() }
}

let resizeTimer = 0
function onResize() {
  clearTimeout(resizeTimer)
  resizeTimer = setTimeout(fullScan, 600) as unknown as number
}

export function startSmart(next: Ctx) {
  const first = !ctx
  const changed = !ctx || ctx.smart !== next.smart || JSON.stringify(ctx.hints) !== JSON.stringify(next.hints) || ctx.blur !== next.blur
  ctx = next
  if (first) {
    loadCache()
    document.addEventListener("visibilitychange", onVisibility)
    addEventListener("resize", onResize, { passive: true })
    if (!document.hidden) observe()
  }
  if (changed) fullScan()
}

export function rescan() { fullScan() }

export function stopSmart() {
  unobserve()
  if (idleHandle) { cic(idleHandle); idleHandle = 0 }
  document.removeEventListener("visibilitychange", onVisibility)
  removeEventListener("resize", onResize)
  for (const el of document.querySelectorAll(`[${ATTR}], [${BLUR}]`)) { el.removeAttribute(ATTR); el.removeAttribute(BLUR) }
  tagged = new Set()
  ctx = null
  lastReport = ""
}

export function blurCount() { return document.querySelectorAll(`[${BLUR}="1"]`).length }
