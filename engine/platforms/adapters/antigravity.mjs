/**
 * Antigravity agent manager (not Antigravity IDE). Electron app; connects over CDP.
 * Target filter: the main page titled "Antigravity" (swarm sidecars only get a transparent sheet).
 * Tokens: --vscode-* are caught generically; editors, terminals and diffs keep a readable backing.
 */
export default {
  id: 'antigravity',
  connection: 'cdp',
  regions: {
    nav: ['.agy-sidebar', '[data-testid="sidebar"]', '.monaco-workbench .part.sidebar'],
    content: ['[data-main-content-body]', '[data-testid="main-content-body"]', '[data-testid="conversation-view"]', '.agy-inset-shell'],
    composer: ['.surface-composer-card', '[data-testid="agent-input-box"]:not(:has(.surface-composer-card))', '.agy-composer'],
    search: ['.quick-input-widget .monaco-inputbox'],
    header: ['.part.titlebar', '.agy-titlebar'],
  },
  preserve: ['.monaco-editor', '.xterm', '.monaco-diff-editor'],
  css: '',
};
