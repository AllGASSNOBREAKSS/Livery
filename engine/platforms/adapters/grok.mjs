/**
 * Grok (xAI) desktop or grok.com. Connects over CDP (desktop) or the browser extension (web).
 * Target filter: grok.com pages.
 */
export default {
  id: 'grok',
  connection: 'cdp-or-extension',
  regions: {
    nav: ['[data-sidebar="sidebar"]', 'aside'],
    content: ['main'],
    composer: ['form:has(textarea) > div', 'form:has(textarea)'],
    search: ['[data-sidebar="sidebar"] input'],
    header: ['header'],
  },
  preserve: [],
  css: '',
};
