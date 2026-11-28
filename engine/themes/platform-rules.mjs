/**
 * Per-platform CSS surface transparency & search/prompt bar selectors.
 * Carefully isolates code editors / xterm terminals so readability & GPU perf stay pristine.
 */
export function buildPlatformCssRules({ glassBlurDecl, searchBarGlassDecl, searchBorderCss }) {
  return `
/* === 1. Antigravity & Antigravity IDE & Cursor === */
html[data-livery="on"][data-livery-platform="antigravity"],
html[data-livery="on"][data-livery-platform="antigravity-ide"],
html[data-livery="on"][data-livery-platform="cursor"] {
  --vscode-editor-background: transparent !important;
  --vscode-editorGutter-background: transparent !important;
  --vscode-sideBar-background: color-mix(in srgb, var(--sidebar) var(--livery-sidebar-alpha, 36%), transparent) !important;
  --vscode-activityBar-background: color-mix(in srgb, var(--sidebar) var(--livery-sidebar-alpha, 36%), transparent) !important;
  --vscode-titleBar-activeBackground: color-mix(in srgb, var(--sidebar) 52%, transparent) !important;
  --vscode-statusBar-background: color-mix(in srgb, var(--sidebar) 44%, transparent) !important;
  --vscode-panel-background: color-mix(in srgb, var(--card) var(--livery-surface-alpha, 40%), transparent) !important;
  --vscode-editorGroupHeader-tabsBackground: transparent !important;
  --vscode-tab-inactiveBackground: transparent !important;
  --vscode-tab-activeBackground: color-mix(in srgb, var(--card) 42%, transparent) !important;
  & .monaco-workbench,
  & .monaco-workbench .part,
  & .monaco-workbench .part.editor,
  & .monaco-workbench .part.editor > .content,
  & .monaco-workbench .editor-container,
  & .monaco-workbench .monaco-editor,
  & .monaco-workbench .monaco-editor-background,
  & .monaco-workbench .monaco-editor .margin,
  & .agy-shell,
  & .agy-inset-shell,
  & .agy-sheet,
  & [data-main-content-body],
  & [data-testid="main-content-body"],
  & [data-testid="conversation-view"],
  & [data-ag-atelier-composer-dock="1"] {
    background: transparent !important;
    background-color: transparent !important;
  }
  & .monaco-workbench .part.sidebar,
  & .monaco-workbench .part.activitybar,
  & .monaco-workbench .part.titlebar,
  & .monaco-workbench .part.statusbar,
  & .monaco-workbench .part.panel {
    background: color-mix(in srgb, var(--sidebar) var(--livery-sidebar-alpha, 36%), transparent) !important;
    ${glassBlurDecl}
  }
  & .quick-input-widget {
    ${searchBarGlassDecl}
    ${searchBorderCss}
    border-radius: var(--livery-search-radius, 20px) !important;
  }
  & [data-testid="conversation-view"]::before,
  & [data-testid="conversation-view"]::after,
  & [data-side-panel-body="true"]::before,
  & [data-side-panel-body="true"]::after {
    display: none !important;
  }
  & [data-testid="conversation-view"] [class*="bg-gradient-to-t"],
  & [data-testid="conversation-view"] [class*="from-background"] {
    background: transparent !important;
  }
  & aside,
  & [data-testid="sidebar"],
  & .bg-sidebar {
    background: color-mix(in srgb, var(--sidebar) var(--livery-sidebar-alpha, 36%), transparent) !important;
    ${glassBlurDecl}
  }
  & [data-testid="agent-input-box"]:not(:has(.surface-composer-card)),
  & .surface-composer-card,
  & .agy-composer,
  & [data-testid="user-message-bubble"] {
    ${searchBarGlassDecl}
    ${searchBorderCss}
    border-radius: var(--livery-search-radius, 20px) !important;
  }
  & .surface-composer-card > div,
  & [data-testid="agent-input-box"] [contenteditable="true"],
  & [data-testid="composer-footer"] {
    background: transparent !important;
  }
}

/* === 2. ChatGPT (chatgpt.com & ChatGPT Desktop) & OpenAI Codex === */
html[data-livery="on"][data-livery-platform="chatgpt"],
html[data-livery="on"][data-livery-platform="codex"] {
  --color-background-surface-primary: transparent !important;
  --color-background-surface-secondary: color-mix(in srgb, var(--card) 30%, transparent) !important;
  --main-surface-primary: transparent !important;
  --sidebar-surface-primary: color-mix(in srgb, var(--sidebar) var(--livery-sidebar-alpha, 36%), transparent) !important;
  & body,
  & #__next,
  & #root,
  & main,
  & .bg-surface,
  & [class*="bg-surface"],
  & [class*="app-shell-main"],
  & [class*="bg-token-main-surface-primary"],
  & [class*="bg-token-bg-primary"] {
    background: transparent !important;
    background-color: transparent !important;
  }
  & nav,
  & aside,
  & [data-testid*="sidebar"],
  & [class*="bg-token-sidebar-surface"] {
    background: color-mix(in srgb, var(--sidebar) var(--livery-sidebar-alpha, 36%), transparent) !important;
    ${glassBlurDecl}
    border-right: 1px solid var(--glass-border) !important;
  }
  & header,
  & .sticky.top-0 {
    background: color-mix(in srgb, var(--card) 26%, transparent) !important;
    ${glassBlurDecl}
  }
  & form[data-type="unified-composer"] > div,
  & [data-testid="composer-background"],
  & .composer-parent form > div,
  & [class*="bg-token-composer-surface"],
  & [class*="ComposerLayoutBody"],
  & [role="dialog"] [class*="search"] {
    ${searchBarGlassDecl}
    ${searchBorderCss}
    border-radius: var(--livery-search-radius, 20px) !important;
  }
  & [class*="bg-background-composer"] {
    background: color-mix(in srgb, var(--card) var(--livery-search-alpha, 34%), transparent) !important;
    border-color: var(--glass-border) !important;
  }
  & #prompt-textarea,
  & #prompt-textarea p,
  & [data-testid="composer-background"] textarea,
  & [class*="ComposerLayoutBody"] .ProseMirror {
    background: transparent !important;
    background-color: transparent !important;
  }
  & [class*="banner-"],
  & [data-message-author-role="user"] > div {
    background: color-mix(in srgb, var(--card) var(--livery-surface-alpha, 40%), transparent) !important;
    ${glassBlurDecl}
    border: 1px solid var(--glass-border) !important;
  }
}

/* === 3. Claude (claude.ai & Claude Desktop) === */
html[data-livery="on"][data-livery-platform="claude"] {
  --bg-000: transparent !important;
  --bg-100: transparent !important;
  --bg-200: color-mix(in srgb, var(--card) var(--livery-surface-alpha, 40%), transparent) !important;
  --bg-300: color-mix(in srgb, var(--sidebar) var(--livery-sidebar-alpha, 36%), transparent) !important;
  &,
  & body,
  & #__next,
  & main,
  & .bg-surface-1,
  & [class*="bg-surface-1"],
  & footer[class*="bg-surface"],
  & .min-h-screen,
  & [class*="bg-bg-100"],
  & [class*="bg-bg-000"],
  & [class*="bg-bg-200"] {
    background: transparent !important;
    background-color: transparent !important;
  }
  & nav,
  & aside,
  & [data-testid="sidebar"],
  & [class*="bg-bg-300"] {
    background: color-mix(in srgb, var(--sidebar) var(--livery-sidebar-alpha, 36%), transparent) !important;
    ${glassBlurDecl}
  }
  & fieldset,
  & [data-testid="chat-input-ssr"],
  & form > div:has(.ProseMirror),
  & div:has(> div > .ProseMirror),
  & [class*="bg-surface-1"] form,
  & main:has(input[type="email"]) > div {
    ${searchBarGlassDecl}
    ${searchBorderCss}
    border-radius: var(--livery-search-radius, 20px) !important;
  }
  & .ProseMirror,
  & div[contenteditable="true"] {
    background: transparent !important;
    background-color: transparent !important;
  }
}

/* === 4. Kimi (kimi.com & kimi.moonshot.cn) === */
html[data-livery="on"][data-livery-platform="kimi"] {
  &,
  & body,
  & #app,
  & #root,
  & main,
  & .app,
  & .main,
  & .layout-content,
  & .chat-page,
  & .chat-editor,
  & .chat-editor-input-wrap,
  & [class*="home-editor"],
  & [class*="mainContent"],
  & [class*="chat-container"],
  & [class*="chatWrapper"],
  & [class*="home-container"] {
    background: transparent !important;
    background-color: transparent !important;
  }
  & aside,
  & nav,
  & .sidebar,
  & .next-sidebar,
  & aside[class*="sidebar"],
  & aside[class*="sider"] {
    background: color-mix(in srgb, var(--sidebar) var(--livery-sidebar-alpha, 36%), transparent) !important;
    ${glassBlurDecl}
  }
  & aside .sidebar-header,
  & aside .sidebar-new-chat,
  & aside .next-sidebar__body,
  & aside [class*="next-sidebar__"] {
    background: transparent !important;
    backdrop-filter: none !important;
    -webkit-backdrop-filter: none !important;
  }
  & .chat-input,
  & .chat-input-box,
  & [class*="input-box"],
  & [class*="search-bar"] {
    ${searchBarGlassDecl}
    ${searchBorderCss}
    border-radius: var(--livery-search-radius, 20px) !important;
  }
  & .chat-input-editor,
  & .chat-input-editor-content,
  & [class*="kimi-scroll-fade"],
  & .chat-input textarea,
  & .chat-input [contenteditable="true"] {
    background: transparent !important;
    background-color: transparent !important;
    border: none !important;
    box-shadow: none !important;
  }
}

/* === 5. DeepSeek (chat.deepseek.com & DeepSeek Harness) === */
html[data-livery="on"][data-livery-platform="deepseek"] {
  & body,
  & #root,
  & #app,
  & main,
  & [class*="ds-scroll-area"],
  & [class*="_frame"],
  & [class*="_centerCol"],
  & [class*="_emptyTabHost"],
  & [class*="_composerSeat"],
  & [class*="_scrollBody"],
  & [class*="_root"]:has([class*="_composerSeat"], [class*="_scrollBody"]) {
    background: transparent !important;
    background-color: transparent !important;
    background-image: none !important;
  }
  & aside,
  & nav,
  & [class*="sidebar"],
  & [class*="ds-sidebar"],
  & [class*="_sidebarCol"],
  & [class*="_panelList"] {
    background: color-mix(in srgb, var(--sidebar) var(--livery-sidebar-alpha, 36%), transparent) !important;
    ${glassBlurDecl}
  }
  & [class*="ds-chat-input"],
  & [class*="chat-input-box"],
  & form:has(#chat-input),
  & div:has(> #chat-input),
  & [class*="_card"]:has([class*="_input"], [contenteditable="true"], textarea) {
    ${searchBarGlassDecl}
    ${searchBorderCss}
    border-radius: var(--livery-search-radius, 20px) !important;
  }
  & #chat-input,
  & [class*="ds-chat-input"] textarea,
  & [class*="_input"][contenteditable="true"] {
    background: transparent !important;
  }
}

/* === 6. OpenCode Desktop & Web === */
html[data-livery="on"][data-livery-platform="opencode"] {
  &,
  & body,
  & #root,
  & main,
  & [data-component="app-shell"],
  & [data-component="tabs"],
  & [data-component="tabs"] > div,
  & [class*="bg-v2-background-bg-base"],
  & [class*="bg-v2-background-bg-deep"] {
    background: transparent !important;
    background-color: transparent !important;
  }
  & aside,
  & nav,
  & [data-component="sidebar"],
  & [class*="sidebar"] {
    background: color-mix(in srgb, var(--sidebar) var(--livery-sidebar-alpha, 36%), transparent) !important;
    ${glassBlurDecl}
  }
  & [data-component="prompt"],
  & [data-slot="prompt"],
  & [class*="prompt-container"],
  & form[class*="prompt-input"],
  & form:has(textarea),
  & form:has([contenteditable="true"]) {
    ${searchBarGlassDecl}
    ${searchBorderCss}
    border-radius: var(--livery-search-radius, 20px) !important;
  }
  & [data-component="prompt"] textarea,
  & [data-slot="prompt"] textarea,
  & form[class*="prompt-input"] [contenteditable="true"] {
    background: transparent !important;
  }
}

/* === 7. Ollama Desktop & Open WebUI === */
html[data-livery="on"][data-livery-platform="ollama"] {
  & body,
  & #app,
  & #root,
  & main,
  & [class*="bg-white"],
  & [class*="dark:bg-gray-900"],
  & [class*="dark:bg-gray-950"] {
    background: transparent !important;
    background-color: transparent !important;
  }
  & #sidebar,
  & aside,
  & nav,
  & [class*="bg-gray-50"] {
    background: color-mix(in srgb, var(--sidebar) var(--livery-sidebar-alpha, 36%), transparent) !important;
    ${glassBlurDecl}
  }
  & #chat-input-container,
  & form:has(#chat-textarea),
  & form:has(textarea),
  & [class*="search-input"],
  & input[type="search"] {
    ${searchBarGlassDecl}
    ${searchBorderCss}
    border-radius: var(--livery-search-radius, 20px) !important;
  }
  & #chat-textarea,
  & form textarea {
    background: transparent !important;
  }
}

/* === 8. Hermes, Gemini, Grok & Universal Search/Prompt Bar Enhancement === */
html[data-livery="on"][data-livery-platform="hermes"],
html[data-livery="on"][data-livery-platform="gemini"],
html[data-livery="on"][data-livery-platform="grok"] {
  --translucency-glass-keep: 18% !important;
  --theme-mix-chrome: 26% !important;
  --theme-mix-sidebar: 36% !important;
  --theme-mix-card: 30% !important;
  --theme-mix-elevated: 34% !important;
  --theme-mix-bubble: 36% !important;
  &,
  & body,
  & body:not(#_),
  & main,
  & #root,
  & #app,
  & [data-glass-opaque],
  & [class*="bg-(--ui-chat-surface-background)"] {
    background: transparent !important;
    background-color: transparent !important;
    background-image: none !important;
  }
  & [data-glass-opaque] > div {
    background: color-mix(in srgb, var(--card) 58%, transparent) !important;
    ${glassBlurDecl}
  }
  & aside,
  & nav,
  & [class*="sidebar"] {
    background: color-mix(in srgb, var(--sidebar) var(--livery-sidebar-alpha, 36%), transparent) !important;
    ${glassBlurDecl}
  }
  & .input-area-container,
  & rich-textarea,
  & [class*="composer-surface"],
  & form:has(textarea),
  & form:has([contenteditable="true"]) {
    ${searchBarGlassDecl}
    ${searchBorderCss}
    border-radius: var(--livery-search-radius, 20px) !important;
  }
}
`;
}
