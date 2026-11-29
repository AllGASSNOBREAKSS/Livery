/**
 * Codex desktop (OpenAI). Same front-end family as ChatGPT; connects over CDP.
 * Target filter: the visible app:// page titled "Codex".
 */
import chatgpt from './chatgpt.mjs';

export default {
  ...chatgpt,
  id: 'codex',
  regions: {
    ...chatgpt.regions,
    nav: ['nav', '[class*="bg-token-sidebar-surface"]', ...chatgpt.regions.nav],
    content: ['main', '[class*="app-shell-main"]'],
    composer: ['[class*="ComposerLayoutBody"]', '[data-testid="composer-background"]', '[class*="bg-token-composer-surface"]', ...chatgpt.regions.composer],
  },
};
