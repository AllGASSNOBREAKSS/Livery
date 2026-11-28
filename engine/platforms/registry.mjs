import os from 'node:os';
import path from 'node:path';

/**
 * Canonical registry of all desktop and web AI platforms supported by Livery.
 * Never touches app binaries or app.asar; operates solely via CDP / WebView2 debug ports
 * or the Livery Companion MV3 browser extension.
 */
export function buildPlatformDefinitions(env = process.env) {
  const home = os.homedir();
  const appData = env.APPDATA || path.join(home, 'AppData', 'Roaming');
  const localAppData = env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
  const programFiles = env.ProgramFiles || 'C:\\Program Files';
  const winAppsAlias = path.join(localAppData, 'Microsoft', 'WindowsApps');

  return [
    {
      id: 'antigravity',
      name: 'Antigravity',
      category: 'desktop',
      brandColor: '#4285F4',
      transport: 'electron-cdp',
      processNames: ['Antigravity.exe', 'Antigravity'],
      exeCandidates: [
        path.join(localAppData, 'Programs', 'Antigravity', 'Antigravity.exe'),
        path.join(localAppData, 'Programs', 'antigravity', 'Antigravity.exe'),
        path.join(programFiles, 'Antigravity', 'Antigravity.exe'),
      ],
      activePortFiles: [
        path.join(appData, 'Antigravity', 'DevToolsActivePort'),
        path.join(localAppData, 'Antigravity', 'DevToolsActivePort'),
        path.join(home, '.config', 'Antigravity', 'DevToolsActivePort'),
        path.join(home, 'Library', 'Application Support', 'Antigravity', 'DevToolsActivePort'),
      ],
      urlMatchers: [/^app:\/\//i, /^vscode-file:\/\//i, /antigravity/i, /workbench/i],
      titleMatchers: [/\bantigravity\b/i],
      webDomains: [],
      defaultDebugPort: null,
    },
    {
      id: 'antigravity-ide',
      name: 'Antigravity IDE',
      category: 'desktop',
      brandColor: '#34A853',
      transport: 'electron-cdp',
      processNames: ['Antigravity IDE.exe'],
      exeCandidates: [
        path.join(localAppData, 'Programs', 'Antigravity IDE', 'Antigravity IDE.exe'),
      ],
      activePortFiles: [
        path.join(appData, 'Antigravity IDE', 'DevToolsActivePort'),
        path.join(localAppData, 'Antigravity IDE', 'DevToolsActivePort'),
        path.join(home, '.config', 'Antigravity IDE', 'DevToolsActivePort'),
      ],
      urlMatchers: [/^vscode-file:\/\//i, /workbench/i, /antigravity/i],
      titleMatchers: [/\bantigravity\b/i],
      webDomains: [],
      defaultDebugPort: null,
    },
    {
      id: 'claude',
      name: 'Claude',
      category: 'both',
      brandColor: '#D97757',
      transport: 'electron-cdp',
      blocksRemoteDebugFlag: true,
      windowsAppId: 'Claude_pzs8sxrjxfjjc!Claude',
      processNames: ['claude.exe', 'Claude.exe'],
      exeCandidates: [
        path.join(winAppsAlias, 'claude-desktop.exe'),
        path.join(localAppData, 'AnthropicClaude', 'claude.exe'),
        path.join(localAppData, 'Programs', 'Claude', 'claude.exe'),
      ],
      exeGlobs: [
        path.join(programFiles, 'WindowsApps', 'Claude_*', 'app', 'claude.exe'),
      ],
      msixGlobs: [path.join(localAppData, 'Packages', 'Claude_*', 'LocalCache', 'Roaming', 'Claude', 'DevToolsActivePort')],
      activePortFiles: [
        path.join(appData, 'Claude', 'DevToolsActivePort'),
        path.join(home, '.config', 'Claude', 'DevToolsActivePort'),
        path.join(home, 'Library', 'Application Support', 'Claude', 'DevToolsActivePort'),
      ],
      urlMatchers: [/claude\.ai/i, /^app:\/\/[-.]?\/?index\.html/i, /claude/i],
      titleMatchers: [/\bclaude\b/i],
      webDomains: ['claude.ai'],
      webAppUrl: 'https://claude.ai',
      defaultDebugPort: null,
    },
    {
      id: 'codex',
      name: 'OpenAI Codex',
      category: 'desktop',
      brandColor: '#10A37F',
      transport: 'electron-cdp',
      processNames: ['Codex.exe', 'codex.exe', 'ChatGPT.exe'],
      exeCandidates: [
        path.join(localAppData, 'Programs', 'OpenAI', 'Codex', 'Codex.exe'),
        path.join(winAppsAlias, 'chatgpt-desktop.exe'),
      ],
      exeGlobs: [
        path.join(programFiles, 'WindowsApps', 'OpenAI.Codex_*', 'app', 'Codex.exe'),
      ],
      msixGlobs: [path.join(localAppData, 'Packages', 'OpenAI.Codex_*', 'LocalCache', 'Roaming', 'Codex', 'DevToolsActivePort')],
      activePortFiles: [
        path.join(appData, 'Codex', 'DevToolsActivePort'),
        path.join(appData, 'Codex', 'web', 'Codex', 'DevToolsActivePort'),
        path.join(home, '.config', 'Codex', 'DevToolsActivePort'),
        path.join(home, 'Library', 'Application Support', 'Codex', 'DevToolsActivePort'),
      ],
      urlMatchers: [/codex/i, /^app:\/\//i],
      titleMatchers: [/\bcodex\b/i],
      webDomains: [],
      defaultDebugPort: 9333,
    },
    {
      id: 'chatgpt',
      name: 'ChatGPT',
      category: 'both',
      brandColor: '#10A37F',
      transport: 'electron-cdp',
      processNames: ['ChatGPT.exe', 'Codex.exe', 'codex.exe'],
      exeCandidates: [
        path.join(winAppsAlias, 'chatgpt-desktop.exe'),
        path.join(localAppData, 'Programs', 'ChatGPT', 'ChatGPT.exe'),
      ],
      exeGlobs: [
        path.join(programFiles, 'WindowsApps', 'OpenAI.Codex_*', 'app', 'ChatGPT.exe'),
        path.join(programFiles, 'WindowsApps', 'OpenAI.ChatGPT-Desktop_*', 'app', 'ChatGPT.exe'),
      ],
      msixGlobs: [
        path.join(localAppData, 'Packages', 'OpenAI.Codex_*', 'LocalCache', 'Roaming', 'Codex', 'DevToolsActivePort'),
        path.join(localAppData, 'Packages', 'OpenAI.ChatGPT-Desktop_*', 'LocalCache', 'Roaming', 'ChatGPT', 'DevToolsActivePort'),
      ],
      activePortFiles: [
        path.join(appData, 'ChatGPT', 'DevToolsActivePort'),
        path.join(appData, 'Codex', 'DevToolsActivePort'),
        path.join(appData, 'Codex', 'web', 'Codex', 'DevToolsActivePort'),
        path.join(home, 'Library', 'Application Support', 'com.openai.chat', 'DevToolsActivePort'),
      ],
      urlMatchers: [/chatgpt\.com/i, /chat\.openai\.com/i, /^app:\/\//i],
      titleMatchers: [/\bchatgpt\b/i],
      webDomains: ['chatgpt.com', 'chat.openai.com'],
      webAppUrl: 'https://chatgpt.com',
      defaultDebugPort: 9333,
    },
    {
      id: 'kimi',
      name: 'Kimi',
      category: 'both',
      brandColor: '#38BDF8',
      transport: 'web-and-electron',
      processNames: ['Kimi.exe', 'kimi.exe'],
      exeCandidates: [
        path.join(localAppData, 'Programs', 'Kimi', 'Kimi.exe'),
      ],
      activePortFiles: [
        path.join(appData, 'Kimi', 'DevToolsActivePort'),
        path.join(appData, 'kimi-desktop', 'DevToolsActivePort'),
      ],
      urlMatchers: [/kimi\.com/i, /kimi\.moonshot\.cn/i],
      titleMatchers: [/\bkimi\b/i],
      webDomains: ['kimi.com', 'www.kimi.com', 'kimi.moonshot.cn'],
      webAppUrl: 'https://kimi.com',
      defaultDebugPort: null,
    },
    {
      id: 'ollama',
      name: 'Ollama & Open WebUI',
      category: 'both',
      brandColor: '#F8FAFC',
      transport: 'webview2-cdp',
      processNames: ['ollama app.exe'],
      exeCandidates: [
        path.join(localAppData, 'Programs', 'Ollama', 'ollama app.exe'),
      ],
      activePortFiles: [
        path.join(appData, 'Ollama', 'DevToolsActivePort'),
        path.join(localAppData, 'Ollama', 'DevToolsActivePort'),
      ],
      urlMatchers: [/ollama/i, /open-webui/i, /^https?:\/\/(?:127\.0\.0\.1|localhost):(?:3000|8080|11434|11435)\b/i],
      titleMatchers: [/\bollama\b/i, /\bopen webui\b/i],
      webDomains: ['localhost:3000', '127.0.0.1:3000', 'localhost:8080', '127.0.0.1:8080'],
      defaultDebugPort: 9229,
    },
    {
      id: 'opencode',
      name: 'OpenCode',
      category: 'both',
      brandColor: '#A855F7',
      transport: 'electron-cdp',
      processNames: ['OpenCode.exe'],
      exeCandidates: [
        path.join(localAppData, 'Programs', '@opencode-aidesktop', 'OpenCode.exe'),
        path.join(localAppData, 'Programs', 'OpenCode', 'OpenCode.exe'),
      ],
      activePortFiles: [
        path.join(appData, 'ai.opencode.desktop', 'DevToolsActivePort'),
        path.join(appData, 'OpenCode', 'DevToolsActivePort'),
        path.join(home, '.config', 'ai.opencode.desktop', 'DevToolsActivePort'),
      ],
      urlMatchers: [/opencode/i, /^https?:\/\/(?:127\.0\.0\.1|localhost):4096\b/i, /^app:\/\//i],
      titleMatchers: [/\bopencode\b/i],
      webDomains: ['localhost:4096', '127.0.0.1:4096'],
      defaultDebugPort: null,
    },
    {
      id: 'deepseek',
      name: 'DeepSeek',
      category: 'both',
      brandColor: '#4D6BFE',
      transport: 'electron-cdp',
      processNames: ['DeepSeek Harness.exe', 'DeepSeek.exe'],
      exeCandidates: [
        path.join(localAppData, 'Programs', 'DeepSeek Harness', 'DeepSeek Harness.exe'),
        path.join(localAppData, 'Programs', 'DeepSeek', 'DeepSeek.exe'),
      ],
      activePortFiles: [
        path.join(appData, '@deepseek-ai', 'dsh-desktop', 'DevToolsActivePort'),
        path.join(appData, '@deepseek-ai', 'DevToolsActivePort'),
        path.join(appData, 'DeepSeek', 'DevToolsActivePort'),
      ],
      urlMatchers: [/chat\.deepseek\.com/i, /deepseek/i],
      titleMatchers: [/\bdeepseek\b/i],
      webDomains: ['chat.deepseek.com'],
      defaultDebugPort: null,
    },
    {
      id: 'hermes',
      name: 'Hermes',
      category: 'desktop',
      brandColor: '#F59E0B',
      transport: 'electron-cdp',
      processNames: ['Hermes.exe'],
      exeCandidates: [
        path.join(localAppData, 'hermes', 'hermes-agent', 'apps', 'desktop', 'release', 'win-unpacked', 'Hermes.exe'),
        path.join(localAppData, 'Programs', 'Hermes', 'Hermes.exe'),
      ],
      activePortFiles: [
        path.join(appData, 'Hermes', 'DevToolsActivePort'),
        path.join(appData, 'hermes-desktop', 'DevToolsActivePort'),
      ],
      urlMatchers: [/hermes/i],
      titleMatchers: [/\bhermes\b/i],
      webDomains: [],
      defaultDebugPort: null,
    },
    {
      id: 'cursor',
      name: 'Cursor',
      category: 'desktop',
      brandColor: '#38BDF8',
      transport: 'electron-cdp',
      blocksRemoteDebugFlag: true,
      processNames: ['Cursor.exe'],
      exeCandidates: [
        path.join(localAppData, 'Programs', 'cursor', 'Cursor.exe'),
      ],
      activePortFiles: [
        path.join(appData, 'Cursor', 'DevToolsActivePort'),
      ],
      urlMatchers: [/^vscode-file:\/\//i, /workbench/i],
      titleMatchers: [/\bcursor\b/i],
      webDomains: [],
      defaultDebugPort: null,
    },
    {
      id: 'gemini',
      name: 'Google Gemini & AI Studio',
      category: 'web',
      brandColor: '#4285F4',
      transport: 'browser-extension',
      processNames: [],
      exeCandidates: [],
      activePortFiles: [],
      urlMatchers: [/gemini\.google\.com/i, /aistudio\.google\.com/i],
      titleMatchers: [/\bgemini\b/i, /\bgoogle ai studio\b/i],
      webDomains: ['gemini.google.com', 'aistudio.google.com'],
      webAppUrl: 'https://gemini.google.com',
      defaultDebugPort: null,
    },
    {
      id: 'grok',
      name: 'xAI Grok',
      category: 'both',
      brandColor: '#E2E8F0',
      transport: 'electron-cdp',
      processNames: ['Grok Bot.exe'],
      exeCandidates: [
        path.join(localAppData, 'Programs', 'Grok Bot', 'Grok Bot.exe'),
      ],
      activePortFiles: [
        path.join(appData, 'Grok Bot', 'DevToolsActivePort'),
      ],
      urlMatchers: [/grok\.com/i, /grok/i],
      titleMatchers: [/\bgrok\b/i],
      webDomains: ['grok.com'],
      webAppUrl: 'https://grok.com',
      defaultDebugPort: null,
    },
  ];
}

export const PLATFORM_DEFINITIONS = Object.freeze(buildPlatformDefinitions());
export const PLATFORM_IDS = Object.freeze(PLATFORM_DEFINITIONS.map((p) => p.id));

export function getPlatformById(id) {
  return PLATFORM_DEFINITIONS.find((p) => p.id === id) || null;
}

/**
 * Resolves which Livery platform ID a given CDP target or URL belongs to.
 */
export function identifyPlatformForTarget(target, env = process.env) {
  const url = String(target?.url || '').trim();
  const title = String(target?.title || '').trim();
  const hint = String(target?.platformHint || '').trim().toLowerCase();

  if (hint && PLATFORM_IDS.includes(hint)) {
    return hint;
  }

  for (const p of PLATFORM_DEFINITIONS) {
    if (p.webDomains.some((dom) => url.toLowerCase().includes(dom))) {
      return p.id;
    }
  }

  if (/\bantigravity ide\b/i.test(title)) return 'antigravity-ide';
  if (/\bantigravity\b/i.test(title) || /antigravity/i.test(url)) return 'antigravity';
  if (/\bcursor\b/i.test(title)) return 'cursor';
  if (/\bclaude\b/i.test(title)) return 'claude';
  if (/\bcodex\b/i.test(title)) return 'codex';
  if (/\bchatgpt\b/i.test(title)) return 'chatgpt';
  if (/\bopencode\b/i.test(title)) return 'opencode';
  if (/\bdeepseek\b/i.test(title)) return 'deepseek';
  if (/\bhermes\b/i.test(title)) return 'hermes';
  if (/\bollama\b/i.test(title) || /\bopen webui\b/i.test(title)) return 'ollama';
  if (/\bkimi\b/i.test(title)) return 'kimi';
  if (/\bgrok\b/i.test(title)) return 'grok';

  // Fallback by DevToolsActivePort path hint if provided
  const portFile = String(target?.portFile || '').toLowerCase();
  if (portFile) {
    for (const p of PLATFORM_DEFINITIONS) {
      if (portFile.includes(p.id)) return p.id;
    }
    if (portFile.includes('ai.opencode.desktop')) return 'opencode';
    if (portFile.includes('@deepseek-ai')) return 'deepseek';
    if (portFile.includes('openai.codex')) return 'codex';
  }

  return 'antigravity';
}
