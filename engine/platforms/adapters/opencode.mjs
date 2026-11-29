/**
 * OpenCode desktop/web dashboard. Electron (or the localhost:4096 web UI); connects over CDP.
 * Target filter: opencode pages on app:// or 127.0.0.1:4096.
 */
export default {
  id: 'opencode',
  connection: 'cdp',
  regions: {
    nav: ['[data-component="sidebar"]'],
    content: ['[data-component="session"]', 'main'],
    composer: ['[data-component="prompt"]', '[data-slot="prompt"]', 'form[class*="prompt-input"]'],
    search: ['[data-component="search"]'],
    header: ['[data-component="header"]', 'header'],
  },
  preserve: ['[data-component="code"]', '[data-component="diff"]', '[data-component="terminal"]'],
  css: '',
};
