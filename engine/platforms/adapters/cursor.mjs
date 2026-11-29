/**
 * Cursor: agent/chat surfaces only. Cursor's production build rejects debugging switches, so
 * Livery only themes it when a supported connection exists; it never bypasses that restriction.
 * Target filter: the vscode-file:// workbench page titled "Cursor".
 */
import antigravity from './antigravity.mjs';

export default {
  ...antigravity,
  id: 'cursor',
  connection: 'cdp-if-allowed',
  regions: {
    nav: ['.part.auxiliarybar', '.monaco-workbench .part.sidebar'],
    content: ['.part.auxiliarybar .pane-body', '.chat-widget'],
    composer: ['.aislash-editor-input', '.composer-input-blur-wrapper', '.interactive-input-part'],
    search: ['.quick-input-widget .monaco-inputbox'],
    header: ['.part.titlebar'],
  },
};
