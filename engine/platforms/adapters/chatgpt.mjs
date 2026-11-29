/**
 * ChatGPT desktop (and chatgpt.com). Electron app; Livery connects over its CDP port.
 * Target filter: page targets on chatgpt.com / app:// with "ChatGPT" in the title.
 * Tokens: --main-surface-*, --sidebar-surface-*, --token-*, --text-*, --border-* are caught generically.
 */
export default {
  id: 'chatgpt',
  connection: 'cdp',
  regions: {
    nav: ['nav[aria-label="Chat history"]', '#stage-slideover-sidebar', '[data-testid="stage-slideover-sidebar"]', '.bg-token-sidebar-surface-primary'],
    content: ['main#main', 'main'],
    composer: ['form[data-type="unified-composer"] > div', '[data-testid="composer-background"]', '#thread-bottom form > div'],
    search: ['[data-testid="search-conversations"]'],
    header: ['#page-header'],
  },
  preserve: ['[data-testid="image-container"]'],
  css: `
html[data-livery="on"] [data-livery-region="composer"] #composer-submit-button:not(:disabled) { background: var(--lv-accent) !important; color: var(--lv-on-accent) !important; }`,
};
