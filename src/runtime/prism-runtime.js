/* PrismDeck Universal In-App Runtime (Safe DOM API only — Trusted Types compatible) */
(function (root) {
  'use strict';
  const G = root || (typeof globalThis !== 'undefined' ? globalThis : window);
  if (!G || !G.document) return;

  // Never self-inject into PrismDeck's own Config Studio UI
  if (
    (typeof G.document.getElementById === 'function' && G.document.getElementById('prismdeck-app')) ||
    /\bprismdeck\b/i.test(String(G.document.title || ''))
  ) {
    return;
  }

  if (G.__PRISMDECK__ && typeof G.__PRISMDECK__.destroy === 'function') {
    G.__PRISMDECK__.destroy();
  }

  const STYLE_ID = 'prismdeck-theme-css';
  const WALLPAPER_ID = 'prismdeck-wallpaper-root';
  const PANEL_HOST_ID = 'prismdeck-panel-host';
  const SVG_NS = 'http://www.w3.org/2000/svg';

  const PRESET_SWATCHES = [
    { id: 'aether-quantum', label: 'Aether', bg: '#070B14', accent: '#38BDF8', appearance: 'dark' },
    { id: 'solaris-neon', label: 'Solaris', bg: '#0B0810', accent: '#F59E0B', appearance: 'dark' },
    { id: 'midnight-glass', label: 'Midnight', bg: '#090D16', accent: '#38BDF8', appearance: 'dark' },
    { id: 'obsidian-slate', label: 'Obsidian', bg: '#0B0C10', accent: '#818CF8', appearance: 'dark' },
    { id: 'tokyo-night', label: 'Tokyo', bg: '#1A1B26', accent: '#7AA2F7', appearance: 'dark' },
    { id: 'sakura', label: 'Sakura', bg: '#140D15', accent: '#F472B6', appearance: 'dark' },
    { id: 'crimson', label: 'Crimson', bg: '#12090C', accent: '#F43F5E', appearance: 'dark' },
    { id: 'catppuccin-mocha', label: 'Mocha', bg: '#1E1E2E', accent: '#CBA6F7', appearance: 'dark' },
    { id: 'dracula', label: 'Dracula', bg: '#282A36', accent: '#BD93F9', appearance: 'dark' },
    { id: 'rose-pine', label: 'Rosé Pine', bg: '#191724', accent: '#EBBCBA', appearance: 'dark' },
    { id: 'gruvbox', label: 'Gruvbox', bg: '#1D2021', accent: '#FABD2F', appearance: 'dark' },
    { id: 'cyberpunk', label: 'Cyberpunk', bg: '#0D091A', accent: '#FF2E97', appearance: 'dark' },
    { id: 'emerald', label: 'Emerald', bg: '#091512', accent: '#34D399', appearance: 'dark' },
    { id: 'amethyst', label: 'Amethyst', bg: '#110D1D', accent: '#A855F7', appearance: 'dark' },
    { id: 'frosted-daylight', label: 'Daylight', bg: '#F3F6FB', accent: '#2563EB', appearance: 'light' },
    { id: 'warm-paper', label: 'Paper', bg: '#F7F4EC', accent: '#B94F2A', appearance: 'light' },
    { id: 'nord-snow', label: 'Nord', bg: '#ECEFF4', accent: '#4C6F99', appearance: 'light' },
    { id: 'sakura-day', label: 'Sakura Day', bg: '#FFF5F8', accent: '#DB2777', appearance: 'light' },
  ];

  const BORDER_STYLES = [
    { id: 'prismatic', label: 'Prismatic' },
    { id: 'specular', label: 'Specular' },
    { id: 'neon', label: 'Neon' },
    { id: 'minimal', label: 'Minimal' },
  ];

  function detectPlatform() {
    if (state.targetPlatform) return state.targetPlatform;
    const host = String(G.location?.hostname || '').toLowerCase();
    const href = String(G.location?.href || '').toLowerCase();
    const title = String(G.document?.title || '').toLowerCase();
    if (host.includes('chatgpt.com') || host.includes('chat.openai.com')) return 'chatgpt';
    if (host.includes('claude.ai')) return 'claude';
    if (host.includes('kimi.com') || host.includes('kimi.moonshot.cn')) return 'kimi';
    if (host.includes('deepseek.com')) return 'deepseek';
    if (host.includes('gemini.google.com') || host.includes('aistudio.google.com')) return 'gemini';
    if (host.includes('grok.com')) return 'grok';
    if (title.includes('opencode') || href.includes(':4096')) return 'opencode';
    if (title.includes('open webui') || title.includes('ollama') || href.includes(':3000') || href.includes(':8080')) return 'ollama';
    if (title.includes('codex')) return 'codex';
    if (title.includes('claude')) return 'claude';
    if (title.includes('chatgpt')) return 'chatgpt';
    if (title.includes('deepseek')) return 'deepseek';
    if (title.includes('hermes')) return 'hermes';
    if (title.includes('cursor')) return 'cursor';
    return 'antigravity';
  }

  function el(tag, attrs, children) {
    const node = G.document.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v === undefined || v === null) continue;
        if (k === 'className') node.className = v;
        else if (k === 'textContent') node.textContent = v;
        else if (k === 'style' && typeof v === 'object') Object.assign(node.style, v);
        else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
        else node.setAttribute(k, String(v));
      }
    }
    if (Array.isArray(children)) {
      for (const child of children) {
        if (child === null || child === undefined) continue;
        node.appendChild(typeof child === 'string' ? G.document.createTextNode(child) : child);
      }
    }
    return node;
  }

  function svgEl(tag, attrs, children) {
    const node = G.document.createElementNS(SVG_NS, tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v === undefined || v === null) continue;
        node.setAttribute(k, String(v));
      }
    }
    if (Array.isArray(children)) {
      for (const child of children) {
        if (child) node.appendChild(child);
      }
    }
    return node;
  }

  let state = {
    config: null,
    compiledCss: '',
    vault: [],
    desktopWallpaper: null,
    studioUrl: 'http://127.0.0.1:19430',
    targetPlatform: '',
    drawerOpen: false,
    drawerTab: 'search',
    mediaBlobs: new Map(),
    pendingBlobs: new Map(),
    objectUrls: [],
    activeMediaKey: '',
  };

  let isDestroyed = false;
  let lastAppliedCss = '';
  let panelHost = null;
  let panelShadow = null;
  let launcherBtn = null;
  let drawerEl = null;
  let mediaQueryList = null;

  function detectHostTheme() {
    const rootEl = G.document.documentElement;
    const body = G.document.body;
    const cls = `${rootEl.className || ''} ${body?.className || ''}`.toLowerCase();
    if (cls.includes('light') && !cls.includes('dark')) return 'light';
    if (cls.includes('dark')) return 'dark';
    const dataTheme = (rootEl.getAttribute('data-theme') || rootEl.getAttribute('data-color-mode') || '').toLowerCase();
    if (dataTheme === 'light') return 'light';
    if (dataTheme === 'dark') return 'dark';
    if (G.matchMedia?.('(prefers-color-scheme: light)').matches) return 'light';
    return 'dark';
  }

  function syncRootAttributes() {
    const rootEl = G.document.documentElement;
    const cfg = state.config;
    const plat = detectPlatform();
    rootEl.setAttribute('data-prism-platform', plat);
    rootEl.setAttribute('data-prism-host-theme', detectHostTheme());
    const platEnabled = !cfg?.platforms || cfg.platforms[plat] !== false;
    if (cfg?.theme?.enabled && platEnabled) {
      rootEl.setAttribute('data-prismdeck', 'on');
    } else {
      rootEl.removeAttribute('data-prismdeck');
    }
    if (cfg?.wallpaper?.enabled && platEnabled) {
      rootEl.setAttribute('data-prismdeck-wallpaper', 'on');
    } else {
      rootEl.removeAttribute('data-prismdeck-wallpaper');
    }
    if (G.document.hidden) rootEl.setAttribute('data-prismdeck-hidden', '1');
    else rootEl.removeAttribute('data-prismdeck-hidden');
  }

  function ensureStyleTag() {
    if (isDestroyed) return;
    const css = state.compiledCss || '';
    const host = G.document.head || G.document.documentElement;
    if (!host) return;
    let tag = G.document.getElementById(STYLE_ID);
    if (!tag) {
      tag = G.document.createElement('style');
      tag.id = STYLE_ID;
      host.appendChild(tag);
    } else if (host.lastElementChild !== tag) {
      host.appendChild(tag);
    }
    if (tag.textContent !== css) {
      tag.textContent = css;
      lastAppliedCss = css;
    }
  }

  function buildMediaUrl(wp) {
    if (!wp) return '';
    if (wp === '__desktop__') {
      const vk = state.desktopWallpaper?.versionKey || '';
      if (!vk) return '';
      const blobKey = `__desktop__:${vk}`;
      if (state.mediaBlobs.has(blobKey)) return state.mediaBlobs.get(blobKey);
      return `${state.studioUrl}/api/desktop-wallpaper?v=${encodeURIComponent(vk)}`;
    }
    if (wp.mediaRel) {
      const blobKey = `${wp.id}:${wp.mediaRel}:${wp.sizeBytes || 0}`;
      if (state.mediaBlobs.has(blobKey)) return state.mediaBlobs.get(blobKey);
    }
    return `${state.studioUrl}/api/wallpapers/${encodeURIComponent(wp.id)}/media`;
  }

  function ensureWallpaperRoot() {
    if (isDestroyed || !G.document.body) return;
    const cfg = state.config;
    const plat = detectPlatform();
    const platEnabled = !cfg?.platforms || cfg.platforms[plat] !== false;
    let rootEl = G.document.getElementById(WALLPAPER_ID);

    if (!cfg?.wallpaper?.enabled || !platEnabled) {
      if (rootEl) rootEl.remove();
      state.activeMediaKey = '';
      return;
    }

    if (!rootEl) {
      rootEl = el('div', { id: WALLPAPER_ID, 'aria-hidden': 'true' }, [
        el('div', { className: 'prismdeck-wp-aura' }),
        el('div', { className: 'prismdeck-wp-scrim' }),
      ]);
      G.document.body.prepend(rootEl);
    }

    const activeId = cfg.wallpaper.activeId;
    const isDesktop = !activeId || activeId === '__desktop__';
    if (isDesktop) {
      rootEl.setAttribute('data-prism-desktop-backdrop', '1');
    } else {
      rootEl.removeAttribute('data-prism-desktop-backdrop');
    }

    const activeWp = isDesktop
      ? (state.desktopWallpaper?.available ? '__desktop__' : null)
      : (state.vault || []).find((i) => i.id === activeId) || null;

    const mediaKey = activeWp === '__desktop__'
      ? `desktop:${state.desktopWallpaper?.versionKey || ''}`
      : activeWp
        ? `${activeWp.id}:${activeWp.mediaRel || ''}:${activeWp.kind || 'image'}`
        : 'aura-only';

    if (state.activeMediaKey === mediaKey) return;
    state.activeMediaKey = mediaKey;

    for (const old of rootEl.querySelectorAll('.prismdeck-wp-media')) {
      old.remove();
    }

    if (!activeWp) return;
    const url = buildMediaUrl(activeWp);
    if (!url) return;

    const scrim = rootEl.querySelector('.prismdeck-wp-scrim');
    if (activeWp !== '__desktop__' && activeWp.kind === 'video') {
      const vid = el('video', {
        className: 'prismdeck-wp-media',
        src: url,
        autoplay: '',
        loop: '',
        muted: '',
        playsinline: '',
        preload: 'auto',
      });
      vid.muted = true;
      vid.play?.().catch(() => {});
      rootEl.insertBefore(vid, scrim || null);
    } else {
      const img = el('img', {
        className: 'prismdeck-wp-media',
        src: url,
        alt: '',
        decoding: 'async',
      });
      img.addEventListener('error', () => {
        img.style.display = 'none';
      });
      rootEl.insertBefore(img, scrim || null);
    }
  }

  async function patchStudioConfig(patch) {
    try {
      const res = await G.fetch(`${state.studioUrl}/api/config`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      if (res.ok) {
        const next = await res.json();
        applyUpdate(next);
      }
    } catch {
      // Offline/extension fallback: apply local state patch visually
      if (state.config) {
        state.config = {
          ...state.config,
          ...patch,
          theme: { ...state.config.theme, ...(patch.theme || {}) },
          searchBar: { ...state.config.searchBar, ...(patch.searchBar || {}) },
          wallpaper: { ...state.config.wallpaper, ...(patch.wallpaper || {}) },
        };
        syncRootAttributes();
        ensureWallpaperRoot();
      }
    }
  }

  function buildPanelStyles() {
    return `
      :host { all: initial; font-family: "Google Sans", system-ui, -apple-system, sans-serif; }
      .pd-fab {
        position: fixed; right: 16px; bottom: 16px; z-index: 2147483000;
        width: 38px; height: 38px; border-radius: 999px;
        border: 1px solid rgba(255,255,255,0.22);
        background: rgba(10, 15, 28, 0.72);
        backdrop-filter: blur(18px) saturate(180%);
        color: #F8FAFC; cursor: pointer;
        display: inline-flex; align-items: center; justify-content: center;
        box-shadow: 0 10px 28px rgba(0,0,0,0.45), 0 0 16px rgba(56,189,248,0.25);
        transition: transform 160ms ease, box-shadow 160ms ease;
      }
      .pd-fab:hover { transform: scale(1.08); box-shadow: 0 12px 32px rgba(0,0,0,0.55), 0 0 22px rgba(56,189,248,0.45); }
      .pd-drawer {
        position: fixed; right: 16px; bottom: 64px; z-index: 2147483001;
        width: 344px; max-height: 500px; overflow-y: auto;
        border-radius: 20px; padding: 14px;
        background: rgba(11, 16, 30, 0.84);
        border: 1px solid rgba(148, 197, 255, 0.20);
        backdrop-filter: blur(26px) saturate(180%);
        color: #F1F5F9;
        box-shadow: 0 24px 60px rgba(0,0,0,0.68), inset 0 1px 0 rgba(255,255,255,0.14);
        font-size: 12.5px;
      }
      .pd-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px; }
      .pd-title { display: flex; align-items: center; gap: 8px; font-weight: 700; font-size: 14px; }
      .pd-badge { font-size: 10px; padding: 2px 7px; border-radius: 999px; background: rgba(56,189,248,0.18); color: #7DD3FC; text-transform: uppercase; letter-spacing: 0.04em; }
      .pd-tabs { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px; background: rgba(255,255,255,0.06); padding: 3px; border-radius: 12px; margin-bottom: 12px; }
      .pd-tab { border: 0; background: transparent; color: #94A3B8; padding: 6px 4px; border-radius: 9px; font-size: 12px; font-weight: 600; cursor: pointer; }
      .pd-tab.active { background: rgba(56,189,248,0.22); color: #F8FAFC; }
      .pd-row { margin-bottom: 10px; }
      .pd-row-head { display: flex; justify-content: space-between; margin-bottom: 4px; color: #CBD5E1; font-size: 11.5px; }
      .pd-slider { width: 100%; accent-color: #38BDF8; cursor: pointer; }
      .pd-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; margin-top: 6px; }
      .pd-chip {
        border: 1px solid rgba(255,255,255,0.12); background: rgba(255,255,255,0.05);
        color: #E2E8F0; border-radius: 10px; padding: 6px 7px; font-size: 11px;
        cursor: pointer; display: flex; align-items: center; gap: 5px;
      }
      .pd-chip.active { border-color: #38BDF8; background: rgba(56,189,248,0.20); color: #FFFFFF; }
      .pd-dot { width: 9px; height: 9px; border-radius: 999px; flex-shrink: 0; }
      .pd-btn {
        width: 100%; border: 1px solid rgba(56,189,248,0.35);
        background: linear-gradient(135deg, rgba(56,189,248,0.22), rgba(168,85,247,0.22));
        color: #FFFFFF; border-radius: 11px; padding: 8px 10px; font-weight: 600; cursor: pointer; margin-top: 6px;
      }
      .pd-toggle-row { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; }
    `;
  }

  function renderDrawerBody() {
    if (!drawerEl || !state.config) return;
    drawerEl.replaceChildren();
    const cfg = state.config;
    const plat = detectPlatform();

    const head = el('div', { className: 'pd-head' }, [
      el('div', { className: 'pd-title' }, [
        el('span', { textContent: 'PrismDeck' }),
        el('span', { className: 'pd-badge', textContent: plat }),
      ]),
      el('button', {
        type: 'button',
        className: 'pd-tab',
        textContent: '✕',
        onClick: () => {
          state.drawerOpen = false;
          syncQuickPanel();
        },
      }),
    ]);
    drawerEl.appendChild(head);

    const tabs = el('div', { className: 'pd-tabs' }, [
      el('button', {
        type: 'button',
        className: `pd-tab${state.drawerTab === 'search' ? ' active' : ''}`,
        textContent: 'Search Bar',
        onClick: () => {
          state.drawerTab = 'search';
          renderDrawerBody();
        },
      }),
      el('button', {
        type: 'button',
        className: `pd-tab${state.drawerTab === 'theme' ? ' active' : ''}`,
        textContent: 'Themes',
        onClick: () => {
          state.drawerTab = 'theme';
          renderDrawerBody();
        },
      }),
      el('button', {
        type: 'button',
        className: `pd-tab${state.drawerTab === 'wallpaper' ? ' active' : ''}`,
        textContent: 'Backdrop',
        onClick: () => {
          state.drawerTab = 'wallpaper';
          renderDrawerBody();
        },
      }),
    ]);
    drawerEl.appendChild(tabs);

    if (state.drawerTab === 'search') {
      const sb = cfg.searchBar || {};
      drawerEl.appendChild(
        el('div', { className: 'pd-row' }, [
          el('div', { className: 'pd-row-head' }, [
            el('span', { textContent: 'Search & Prompt Bar Opacity' }),
            el('span', { textContent: `${Math.round((sb.opacity ?? 0.34) * 100)}%` }),
          ]),
          el('input', {
            type: 'range',
            className: 'pd-slider',
            min: '0.05',
            max: '0.95',
            step: '0.01',
            value: String(sb.opacity ?? 0.34),
            onInput: (e) => patchStudioConfig({ searchBar: { opacity: Number(e.target.value) } }),
          }),
        ])
      );
      drawerEl.appendChild(
        el('div', { className: 'pd-row' }, [
          el('div', { className: 'pd-row-head' }, [
            el('span', { textContent: 'Search Bar Glass Blur' }),
            el('span', { textContent: `${sb.blur ?? 24}px` }),
          ]),
          el('input', {
            type: 'range',
            className: 'pd-slider',
            min: '0',
            max: '36',
            step: '1',
            value: String(sb.blur ?? 24),
            onInput: (e) => patchStudioConfig({ searchBar: { blur: Number(e.target.value) } }),
          }),
        ])
      );
      drawerEl.appendChild(
        el('div', { className: 'pd-row' }, [
          el('div', { className: 'pd-row-head' }, [el('span', { textContent: 'Search Bar Border Style' })]),
          el(
            'div',
            { className: 'pd-grid' },
            BORDER_STYLES.map((b) =>
              el('button', {
                type: 'button',
                className: `pd-chip${sb.borderStyle === b.id ? ' active' : ''}`,
                textContent: b.label,
                onClick: () => patchStudioConfig({ searchBar: { borderStyle: b.id } }),
              })
            )
          ),
        ])
      );
    } else if (state.drawerTab === 'theme') {
      drawerEl.appendChild(
        el('div', { className: 'pd-row' }, [
          el('div', { className: 'pd-row-head' }, [
            el('span', { textContent: 'Glass Blur' }),
            el('span', { textContent: `${cfg.theme.glassBlur}px` }),
          ]),
          el('input', {
            type: 'range',
            className: 'pd-slider',
            min: '0',
            max: '36',
            step: '1',
            value: String(cfg.theme.glassBlur),
            onInput: (e) => patchStudioConfig({ theme: { glassBlur: Number(e.target.value) } }),
          }),
        ])
      );
      drawerEl.appendChild(
        el(
          'div',
          { className: 'pd-grid' },
          PRESET_SWATCHES.map((p) =>
            el(
              'button',
              {
                type: 'button',
                className: `pd-chip${cfg.theme.preset === p.id ? ' active' : ''}`,
                onClick: () => patchStudioConfig({ theme: { preset: p.id } }),
              },
              [el('span', { className: 'pd-dot', style: { background: p.accent } }), el('span', { textContent: p.label })]
            )
          )
        )
      );
    } else {
      const wp = cfg.wallpaper;
      drawerEl.appendChild(
        el('div', { className: 'pd-toggle-row' }, [
          el('span', { textContent: 'Enable Wallpaper Backdrop' }),
          el('input', {
            type: 'checkbox',
            checked: wp.enabled ? 'checked' : null,
            onChange: (e) => patchStudioConfig({ wallpaper: { enabled: e.target.checked } }),
          }),
        ])
      );
      drawerEl.appendChild(
        el('div', { className: 'pd-row' }, [
          el('div', { className: 'pd-row-head' }, [
            el('span', { textContent: 'Backdrop Opacity' }),
            el('span', { textContent: `${Math.round(wp.opacity * 100)}%` }),
          ]),
          el('input', {
            type: 'range',
            className: 'pd-slider',
            min: '0.05',
            max: '1',
            step: '0.02',
            value: String(wp.opacity),
            onInput: (e) => patchStudioConfig({ wallpaper: { opacity: Number(e.target.value) } }),
          }),
        ])
      );
      drawerEl.appendChild(
        el('div', { className: 'pd-row' }, [
          el('div', { className: 'pd-row-head' }, [
            el('span', { textContent: 'Backdrop Brightness' }),
            el('span', { textContent: `${Math.round((wp.brightness ?? 0.96) * 100)}%` }),
          ]),
          el('input', {
            type: 'range',
            className: 'pd-slider',
            min: '0.25',
            max: '1.4',
            step: '0.02',
            value: String(wp.brightness ?? 0.96),
            onInput: (e) => patchStudioConfig({ wallpaper: { brightness: Number(e.target.value) } }),
          }),
        ])
      );
      drawerEl.appendChild(
        el('div', { className: 'pd-row' }, [
          el('div', { className: 'pd-row-head' }, [
            el('span', { textContent: 'Matte Overlay' }),
            el('span', { textContent: `${Math.round((wp.matte ?? 0.18) * 100)}%` }),
          ]),
          el('input', {
            type: 'range',
            className: 'pd-slider',
            min: '0',
            max: '0.85',
            step: '0.02',
            value: String(wp.matte ?? 0.18),
            onInput: (e) => patchStudioConfig({ wallpaper: { matte: Number(e.target.value) } }),
          }),
        ])
      );
      drawerEl.appendChild(
        el('div', { className: 'pd-row' }, [
          el('div', { className: 'pd-row-head' }, [
            el('span', { textContent: 'Backdrop Dim Scrim' }),
            el('span', { textContent: `${Math.round(wp.dim * 100)}%` }),
          ]),
          el('input', {
            type: 'range',
            className: 'pd-slider',
            min: '0',
            max: '0.85',
            step: '0.02',
            value: String(wp.dim),
            onInput: (e) => patchStudioConfig({ wallpaper: { dim: Number(e.target.value) } }),
          }),
        ])
      );
      drawerEl.appendChild(
        el('button', {
          type: 'button',
          className: 'pd-btn',
          textContent: 'Desktop Wallpaper (Acrylic)',
          onClick: () => patchStudioConfig({ wallpaper: { enabled: true, activeId: '__desktop__' } }),
        })
      );
    }

    drawerEl.appendChild(
      el('button', {
        type: 'button',
        className: 'pd-btn',
        textContent: 'Open PrismDeck Studio ↗',
        onClick: () => {
          G.fetch(`${state.studioUrl}/api/studio/open`, { method: 'POST' }).catch(() => {
            G.open?.(state.studioUrl, '_blank', 'noopener');
          });
        },
      })
    );
  }

  function syncQuickPanel() {
    if (isDestroyed || !G.document.body) return;
    if (!state.config?.ui?.showQuickLauncher) {
      if (panelHost) {
        panelHost.remove();
        panelHost = null;
        panelShadow = null;
        launcherBtn = null;
        drawerEl = null;
      }
      return;
    }

    if (!panelHost) {
      panelHost = el('div', { id: PANEL_HOST_ID });
      panelShadow = panelHost.attachShadow({ mode: 'open' });
      const styleNode = el('style', { textContent: buildPanelStyles() });
      launcherBtn = el(
        'button',
        {
          type: 'button',
          className: 'pd-fab',
          title: 'PrismDeck Quick Panel (Ctrl+Shift+Alt+P)',
          onClick: () => {
            state.drawerOpen = !state.drawerOpen;
            syncQuickPanel();
          },
        },
        [
          svgEl('svg', { width: '18', height: '18', viewBox: '0 0 24 24', fill: 'none' }, [
            svgEl('polygon', {
              points: '12,2 21,12 12,22 3,12',
              stroke: '#38BDF8',
              'stroke-width': '2',
              fill: 'rgba(56,189,248,0.22)',
            }),
          ]),
        ]
      );
      drawerEl = el('div', { className: 'pd-drawer', style: { display: 'none' } });
      panelShadow.appendChild(styleNode);
      panelShadow.appendChild(launcherBtn);
      panelShadow.appendChild(drawerEl);
      G.document.body.appendChild(panelHost);
    }

    if (drawerEl) {
      drawerEl.style.display = state.drawerOpen ? 'block' : 'none';
      if (state.drawerOpen) renderDrawerBody();
    }
  }

  function applyUpdate(payload) {
    if (isDestroyed || !payload || typeof payload !== 'object') return;
    if (payload.config) state.config = payload.config;
    if (typeof payload.compiledCss === 'string') state.compiledCss = payload.compiledCss;
    if (Array.isArray(payload.vault)) state.vault = payload.vault;
    if (payload.desktopWallpaper !== undefined) state.desktopWallpaper = payload.desktopWallpaper;
    if (typeof payload.studioUrl === 'string' && payload.studioUrl) state.studioUrl = payload.studioUrl;
    if (typeof payload.targetPlatform === 'string' && payload.targetPlatform) {
      state.targetPlatform = payload.targetPlatform;
    }

    syncRootAttributes();
    ensureStyleTag();
    ensureWallpaperRoot();
    syncQuickPanel();
  }

  function onKeyDown(ev) {
    if (ev.ctrlKey && ev.shiftKey && ev.altKey && String(ev.key || '').toLowerCase() === 'p') {
      ev.preventDefault();
      state.drawerOpen = !state.drawerOpen;
      syncQuickPanel();
    }
  }

  function onVisibilityChange() {
    syncRootAttributes();
  }

  function beginMediaBlob(key, mimeType) {
    state.pendingBlobs.set(key, { mimeType: mimeType || 'application/octet-stream', chunks: [] });
  }

  function appendMediaBlobChunk(key, base64Chunk) {
    const entry = state.pendingBlobs.get(key);
    if (!entry || !base64Chunk) return;
    const bin = G.atob(base64Chunk);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    entry.chunks.push(bytes);
  }

  function finishMediaBlob(key) {
    const entry = state.pendingBlobs.get(key);
    state.pendingBlobs.delete(key);
    if (!entry) return false;
    const blob = new Blob(entry.chunks, { type: entry.mimeType });
    const url = URL.createObjectURL(blob);
    state.objectUrls.push(url);
    state.mediaBlobs.set(key, url);
    state.activeMediaKey = '';
    ensureWallpaperRoot();
    return true;
  }

  function hasMediaBlob(key) {
    return state.mediaBlobs.has(key);
  }

  function destroy() {
    if (isDestroyed) return;
    isDestroyed = true;
    G.document.removeEventListener('keydown', onKeyDown, true);
    G.document.removeEventListener('visibilitychange', onVisibilityChange);
    G.document.getElementById(STYLE_ID)?.remove();
    G.document.getElementById(WALLPAPER_ID)?.remove();
    G.document.getElementById(PANEL_HOST_ID)?.remove();
    const rootEl = G.document.documentElement;
    rootEl.removeAttribute('data-prismdeck');
    rootEl.removeAttribute('data-prismdeck-wallpaper');
    rootEl.removeAttribute('data-prism-platform');
    rootEl.removeAttribute('data-prism-host-theme');
    rootEl.removeAttribute('data-prismdeck-hidden');
    for (const u of state.objectUrls) {
      try {
        URL.revokeObjectURL(u);
      } catch {
        // Ignore
      }
    }
    state.objectUrls = [];
    state.mediaBlobs.clear();
    state.pendingBlobs.clear();
  }

  G.document.addEventListener('keydown', onKeyDown, true);
  G.document.addEventListener('visibilitychange', onVisibilityChange);
  if (G.matchMedia) {
    mediaQueryList = G.matchMedia('(prefers-color-scheme: light)');
    mediaQueryList.addEventListener?.('change', syncRootAttributes);
  }

  if (G.document.readyState === 'loading') {
    G.document.addEventListener('DOMContentLoaded', () => {
      ensureStyleTag();
      ensureWallpaperRoot();
      syncQuickPanel();
    }, { once: true });
  }

  G.__PRISMDECK__ = {
    applyUpdate,
    beginMediaBlob,
    appendMediaBlobChunk,
    finishMediaBlob,
    hasMediaBlob,
    destroy,
  };
})(typeof window !== 'undefined' ? window : globalThis);
