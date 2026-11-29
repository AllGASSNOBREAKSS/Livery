import antigravity from './antigravity.mjs';
import chatgpt from './chatgpt.mjs';
import claude from './claude.mjs';
import codex from './codex.mjs';
import cursor from './cursor.mjs';
import deepseek from './deepseek.mjs';
import grok from './grok.mjs';
import opencode from './opencode.mjs';

/** Per-app adapters: region selectors, preserve exceptions and small per-app fixes. */
export const ADAPTERS = Object.freeze({ antigravity, chatgpt, codex, claude, cursor, deepseek, grok, opencode });

const EMPTY = { regions: {}, preserve: [], css: '' };

/** The part of an adapter the runtime needs (selectors only). */
export function adapterFor(platformId) {
  const a = ADAPTERS[platformId] || EMPTY;
  return { regions: a.regions || {}, preserve: a.preserve || [], noGeometry: a.noGeometry || [] };
}

export function adapterCss(platformId) {
  return ADAPTERS[platformId]?.css || '';
}
