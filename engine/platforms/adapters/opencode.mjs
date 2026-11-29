/**
 * OpenCode desktop/web dashboard. Electron (or the localhost:4096 web UI); connects over CDP.
 * Target filter: opencode pages on app:// or 127.0.0.1:4096.
 *
 * From the recon dump (D:\Livery\recon\opencode): the session list ([data-component="sidebar"]) is
 * collapsed by default; the left column is the chat (session turns + prompt dock), the right column is
 * the review pane (tabs + session-review-v2 with its own file sidebar). The chat column must never be
 * taken for the nav, so geometry is off for nav here.
 */
export default {
  id: 'opencode',
  connection: 'cdp',
  regions: {
    nav: ['[data-component="sidebar"]'],
    content: ['main'],
    composer: ['[data-component="prompt-input-v2"]', '[data-component="prompt"]'],
    search: ['[data-component="text-input-v2"]'],
    header: ['[data-component="titlebar-v2"]'],
  },
  noGeometry: ['nav'],
  preserve: ['[data-component*="diff"]', '[data-component*="code"]', '[data-component*="terminal"]', '.xterm', 'pre'],
  css: `
/* OpenCode: keep the resize handles visible and the panes from collapsing; the composer stays in its row. */
html[data-livery="on"] [data-component="resize-handle"] { background: transparent !important; }
html[data-livery="on"] [data-component="prompt-input-v2"] { max-width: 100% !important; box-sizing: border-box !important; }
html[data-livery="on"] [data-component="session-prompt-dock"] { background: transparent !important; }
html[data-livery="on"] [data-component="titlebar-tabs-fade-left"], html[data-livery="on"] [data-component="titlebar-tabs-fade-right"] { display: none !important; }`,
};
