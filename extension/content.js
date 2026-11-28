(function () {
  'use strict';
  const STYLE_ID = 'prismdeck-theme-css';
  const WALLPAPER_ID = 'prismdeck-wallpaper-root';
  let currentMediaKey = '';

  function detectPlatform() {
    const host = (location.hostname || '').toLowerCase();
    const href = (location.href || '').toLowerCase();
    if (host.includes('chatgpt.com') || host.includes('chat.openai.com')) return 'chatgpt';
    if (host.includes('claude.ai')) return 'claude';
    if (host.includes('kimi.com') || host.includes('kimi.moonshot.cn')) return 'kimi';
    if (host.includes('deepseek.com')) return 'deepseek';
    if (host.includes('gemini.google.com') || host.includes('aistudio.google.com')) return 'gemini';
    if (host.includes('grok.com')) return 'grok';
    if (href.includes(':4096')) return 'opencode';
    if (href.includes(':3000') || href.includes(':8080')) return 'ollama';
    return 'chatgpt';
  }

  function applyPayload(payload) {
    if (!payload || !payload.config) return;
    const plat = detectPlatform();
    const enabled = payload.config.platforms?.[plat] !== false;
    const root = document.documentElement;
    root.setAttribute('data-prism-platform', plat);

    if (payload.config.theme?.enabled && enabled) root.setAttribute('data-prismdeck', 'on');
    else root.removeAttribute('data-prismdeck');

    if (payload.config.wallpaper?.enabled && enabled) root.setAttribute('data-prismdeck-wallpaper', 'on');
    else root.removeAttribute('data-prismdeck-wallpaper');

    const host = document.head || document.documentElement;
    if (host) {
      let styleEl = document.getElementById(STYLE_ID);
      if (!styleEl) {
        styleEl = document.createElement('style');
        styleEl.id = STYLE_ID;
        host.appendChild(styleEl);
      }
      if (styleEl.textContent !== (payload.compiledCss || '')) {
        styleEl.textContent = payload.compiledCss || '';
      }
    }

    const mountWallpaper = () => {
      if (!document.body) return;
      let wpRoot = document.getElementById(WALLPAPER_ID);
      if (!payload.config.wallpaper?.enabled || !enabled) {
        wpRoot?.remove();
        currentMediaKey = '';
        return;
      }
      if (!wpRoot) {
        wpRoot = document.createElement('div');
        wpRoot.id = WALLPAPER_ID;
        wpRoot.setAttribute('aria-hidden', 'true');
        const aura = document.createElement('div');
        aura.className = 'prismdeck-wp-aura';
        const scrim = document.createElement('div');
        scrim.className = 'prismdeck-wp-scrim';
        wpRoot.appendChild(aura);
        wpRoot.appendChild(scrim);
        document.body.prepend(wpRoot);
      }
      const key = payload.inlineMediaKey || 'aura';
      if (currentMediaKey === key) return;
      currentMediaKey = key;
      for (const old of wpRoot.querySelectorAll('.prismdeck-wp-media')) old.remove();
      if (payload.inlineMediaDataUrl) {
        const img = document.createElement('img');
        img.className = 'prismdeck-wp-media';
        img.src = payload.inlineMediaDataUrl;
        img.alt = '';
        const scrim = wpRoot.querySelector('.prismdeck-wp-scrim');
        wpRoot.insertBefore(img, scrim || null);
      }
    };

    if (document.body) mountWallpaper();
    else document.addEventListener('DOMContentLoaded', mountWallpaper, { once: true });
  }

  chrome.storage.local.get(['prismdeckPayload'], (res) => {
    if (res?.prismdeckPayload) applyPayload(res.prismdeckPayload);
  });
  chrome.runtime.sendMessage({ type: 'PRISMDECK_REQUEST_SYNC' }).catch(() => {});
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.type === 'PRISMDECK_UPDATE' && msg.payload) applyPayload(msg.payload);
  });
})();
