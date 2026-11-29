/**
 * DeepSeek desktop (DeepSeek Harness) and chat.deepseek.com. Electron; connects over CDP.
 * Target filter: chat.deepseek.com or the Harness app page.
 */
export default {
  id: 'deepseek',
  connection: 'cdp',
  regions: {
    nav: ['[class*="_sidebarCol"]', '[class*="ds-sidebar"]'],
    content: ['[class*="_centerCol"]', 'main'],
    composer: ['[class*="ds-chat-input"]', '[class*="chat-input-box"]', '[class*="_card"]:has(textarea, [contenteditable="true"])'],
    search: ['[class*="ds-sidebar"] input'],
    header: [],
  },
  preserve: [],
  css: '',
};
