/**
 * Claude desktop, including Claude Code inside it. Claude.exe rejects debugging flags, so Livery
 * never passes one: it themes claude.ai in the Glass Window or through the browser extension.
 * Target filter: claude.ai pages.
 * Tokens: --bg-000..500, --text-000..500, --border-*, --accent-* (hsl channel tokens) are caught
 * generically; channel-format surfaces are cleared by the sweep.
 */
export default {
  id: 'claude',
  connection: 'glass-window-or-extension',
  regions: {
    nav: ['nav[data-testid="menu-sidebar"]', 'nav'],
    content: ['main', '[data-testid="conversation"]'],
    composer: ['fieldset:has([contenteditable="true"])', '[data-testid="chat-input-ssr"]'],
    search: ['input[placeholder*="Search" i]'],
    header: ['header'],
  },
  preserve: [],
  css: '',
};
