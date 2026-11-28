/**
 * Per-platform role hints for Smart Mode.
 *
 * Smart Mode classifies surfaces by layout on its own (see runtime/src/smart.ts). These hints are
 * the verified selectors from v1 (HANDOFF.md §6) expressed as roles, so the runtime can tag known
 * surfaces instantly and precisely. The CSS never targets these selectors directly; it targets
 * `[data-livery-role=…]`, which keeps broad matches like Kimi's `.app.has-sidebar` from blurring
 * the whole screen.
 *
 * Roles: app-bg (made clear), sidebar, task-panel, composer, search, header, card, bubble-user,
 * bubble-ai, modal, menu, upsell, disclaimer, model-picker.
 */
export const PLATFORM_HINTS = {
  chatgpt: {
    'app-bg': ['body', '#__next', '#root', 'main', '.bg-surface', '[class*="app-shell-main"]', '[class*="bg-token-main-surface-primary"]', '[class*="bg-token-bg-primary"]', '[class*="bg-background-composer"]:not(:has(textarea, [contenteditable="true"]))'],
    sidebar: ['nav[aria-label]', '[class*="bg-token-sidebar-surface"]', '[data-testid*="sidebar"]'],
    composer: ['form[data-type="unified-composer"] > div', '[data-testid="composer-background"]', '[class*="ComposerLayoutBody"]', '[class*="bg-token-composer-surface"]'],
    'task-panel': ['[data-testid*="thread-sidebar"]', '[class*="right-panel"]', '[class*="TaskPanel"]', '[class*="task-output"]'],
    header: ['header', '#page-header'],
    'bubble-user': ['[data-message-author-role="user"] .user-message-bubble-color', '[data-message-author-role="user"] > div > div'],
    'bubble-ai': ['[data-message-author-role="assistant"]'],
    upsell: ['[data-testid*="upgrade"]', 'a[href*="pricing"]', '[class*="upsell"]'],
    disclaimer: ['[class*="view-transition-composer-disclaimer"]', '[data-testid="disclaimer"]'],
    'model-picker': ['[data-testid="model-switcher-dropdown-button"]', 'button[aria-label*="Model selector"]'],
  },
  codex: {
    'app-bg': ['body', '#root', 'main', '.bg-surface', '[class*="app-shell-main"]', '[class*="bg-token-main-surface-primary"]', '[class*="bg-background-composer"]:not(:has(textarea, [contenteditable="true"]))'],
    sidebar: ['nav', '[class*="bg-token-sidebar-surface"]'],
    composer: ['[class*="ComposerLayoutBody"]', '[data-testid="composer-background"]', '[class*="bg-token-composer-surface"]'],
    'task-panel': ['[class*="right-panel"]', '[class*="TaskPanel"]', '[class*="task-output"]', '[class*="output-panel"]'],
    header: ['header'],
    upsell: ['[data-testid*="upgrade"]', '[class*="upsell"]'],
  },
  claude: {
    'app-bg': ['body', '#__next', 'main', '.bg-surface-1', '[class*="bg-bg-100"]', '[class*="bg-bg-000"]', '.min-h-screen'],
    sidebar: ['nav', '[data-testid="sidebar"]', '[class*="bg-bg-300"]'],
    composer: ['fieldset', '[data-testid="chat-input-ssr"]'],
    'task-panel': ['[data-testid*="artifact"]', '[class*="artifact-panel"]'],
    'bubble-user': ['[data-testid="user-message"]'],
    'bubble-ai': ['.font-claude-message', '[data-testid*="assistant-message"]'],
    upsell: ['a[href*="/upgrade"]', '[data-testid*="upgrade"]'],
    disclaimer: ['[class*="disclaimer"]'],
    'model-picker': ['[data-testid="model-selector-dropdown"]'],
  },
  kimi: {
    'app-bg': ['body', '#app', '#root', '.main', '.layout-content', '.chat-page', '.chat-editor', '.chat-editor-input-wrap', '[class*="home-editor"]', '[class*="mainContent"]', '[class*="chat-container"]', '[class*="home-container"]'],
    sidebar: ['.sidebar', '.next-sidebar', 'aside[class*="sidebar"]', 'aside[class*="sider"]'],
    composer: ['.chat-input', '.chat-input-box', '[class*="input-box"]'],
    search: ['[class*="search-bar"]'],
    upsell: ['[class*="vip"]', '[class*="upgrade"]'],
  },
  deepseek: {
    'app-bg': ['body', '#root', '#app', 'main', '[class*="ds-scroll-area"]', '[class*="_frame"]', '[class*="_centerCol"]', '[class*="_emptyTabHost"]', '[class*="_composerSeat"]', '[class*="_scrollBody"]'],
    sidebar: ['[class*="ds-sidebar"]', '[class*="_sidebarCol"]'],
    composer: ['[class*="ds-chat-input"]', '[class*="chat-input-box"]', '[class*="_card"]:has(textarea, [contenteditable="true"])'],
  },
  ollama: {
    'app-bg': ['body', '#app', '#root', 'main', '[class*="dark:bg-gray-900"]', '[class*="dark:bg-gray-950"]'],
    sidebar: ['#sidebar', 'aside'],
    composer: ['#chat-input-container', 'form:has(#chat-textarea)'],
    search: ['[class*="search-input"]'],
  },
  opencode: {
    'app-bg': ['body', '#root', 'main', '[data-component="app-shell"]', '[data-component="tabs"]', '[class*="bg-v2-background-bg-base"]', '[class*="bg-v2-background-bg-deep"]'],
    sidebar: ['[data-component="sidebar"]'],
    composer: ['[data-component="prompt"]', '[data-slot="prompt"]', 'form[class*="prompt-input"]'],
  },
  hermes: {
    'app-bg': ['body', 'main', '#root', '#app', '[data-glass-opaque]', '[class*="bg-(--ui-chat-surface-background)"]'],
    composer: ['[class*="composer-surface"]', 'form:has(textarea)'],
  },
  antigravity: {
    'app-bg': ['.monaco-workbench', '.agy-shell', '.agy-inset-shell', '.agy-sheet', '[data-main-content-body]', '[data-testid="main-content-body"]', '[data-testid="conversation-view"]'],
    sidebar: ['.monaco-workbench .part.sidebar', '.monaco-workbench .part.auxiliarybar'],
    composer: ['.surface-composer-card', '[data-testid="agent-input-box"]:not(:has(.surface-composer-card))', '.agy-composer'],
    search: ['.quick-input-widget'],
    'bubble-user': ['[data-testid="user-message-bubble"]'],
  },
  gemini: {
    composer: ['.input-area-container', 'rich-textarea'],
  },
  grok: {
    composer: ['form:has(textarea)'],
  },
};
PLATFORM_HINTS['antigravity-ide'] = PLATFORM_HINTS.antigravity;
PLATFORM_HINTS.cursor = PLATFORM_HINTS.antigravity;
Object.freeze(PLATFORM_HINTS);

/**
 * Host CSS variables that drive large opaque backgrounds or text. Overriding the variable is
 * cheaper and more complete than chasing every element that reads it.
 */
export function platformVarOverrides(platformId) {
  switch (platformId) {
    case 'chatgpt':
    case 'codex':
      return `
  --main-surface-primary: transparent !important;
  --main-surface-secondary: var(--lv-tint) !important;
  --color-background-surface-primary: transparent !important;
  --color-background-surface-secondary: var(--lv-tint) !important;
  --sidebar-surface-primary: var(--lv-glass) !important;
  --text-primary: var(--lv-text) !important;
  --text-secondary: var(--lv-muted) !important;
  --text-tertiary: var(--lv-muted) !important;`;
    case 'claude':
      return `
  --bg-000: transparent !important;
  --bg-100: transparent !important;
  --bg-200: var(--lv-tint) !important;
  --bg-300: var(--lv-glass) !important;
  --text-000: var(--lv-text) !important;
  --text-100: var(--lv-text) !important;
  --text-200: var(--lv-muted) !important;
  --text-300: var(--lv-muted) !important;`;
    case 'antigravity':
    case 'antigravity-ide':
    case 'cursor':
      return `
  --vscode-sideBar-background: var(--lv-glass) !important;
  --vscode-activityBar-background: var(--lv-glass) !important;
  --vscode-titleBar-activeBackground: var(--lv-tint) !important;
  --vscode-titleBar-inactiveBackground: var(--lv-tint) !important;
  --vscode-statusBar-background: var(--lv-tint) !important;
  --vscode-panel-background: var(--lv-glass-solid) !important;
  --vscode-editorGroupHeader-tabsBackground: var(--lv-tint) !important;
  --vscode-tab-inactiveBackground: transparent !important;
  --vscode-focusBorder: var(--lv-accent) !important;`;
    case 'hermes':
      return `
  --theme-mix-chrome: 26% !important;
  --theme-mix-sidebar: 36% !important;`;
    default:
      return '';
  }
}
