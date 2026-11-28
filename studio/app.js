import { DICT } from './i18n.js';

function el(tag, attrs, children) {
  const node = document.createElement(tag);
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
      if (child === undefined || child === null) continue;
      node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
    }
  }
  return node;
}

const TABS = ['platforms', 'search', 'wallpaper', 'css', 'lifecycle'];

const state = {
  activeTab: 'platforms',
  payload: null,
  platforms: [],
  extensionDir: '',
  weScan: null,
  advisor: null,
  autostart: null,
  presetFilter: 'all',
  customCssDraft: '',
  uploadProgress: null,
};

function toast(msg) {
  const host = document.getElementById('toast-container');
  if (!host) return;
  const node = el('div', { className: 'toast', textContent: msg });
  host.appendChild(node);
  setTimeout(() => node.remove(), 3200);
}

async function api(url, opts = {}) {
  const res = await fetch(url, opts);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

async function patchConfig(patch) {
  const payload = await api('/api/config', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  state.payload = payload;
  renderAll();
}

function makeSlider({ label, valueText, min, max, step, value, onInput }) {
  const valSpan = el('span', { textContent: valueText });
  const input = el('input', {
    type: 'range',
    min: String(min),
    max: String(max),
    step: String(step),
    value: String(value),
    onInput: (e) => onInput(Number(e.target.value), valSpan),
  });
  return el('div', { className: 'slider-row' }, [
    el('div', { className: 'slider-head' }, [el('span', { textContent: label }), valSpan]),
    input,
  ]);
}

function renderSidebar() {
  const nav = document.getElementById('sidebar-nav');
  nav.replaceChildren();
  for (const id of TABS) {
    nav.appendChild(
      el('button', {
        type: 'button',
        role: 'tab',
        'aria-selected': state.activeTab === id ? 'true' : 'false',
        className: `nav-btn${state.activeTab === id ? ' active' : ''}`,
        textContent: DICT.en.tabs[id],
        onClick: () => {
          state.activeTab = id;
          renderAll();
        },
      })
    );
  }

  const footer = document.getElementById('sidebar-footer');
  footer.replaceChildren();
  const cdp = state.payload?.cdpStatus;
  const connCount = cdp?.targetCount || 0;
  const plats = (cdp?.platformsConnected || []).join(', ') || 'None yet';
  footer.appendChild(
    el('div', {}, [
      el('span', {
        className: `pill ${connCount > 0 ? 'good' : 'warn'}`,
        textContent: connCount > 0 ? `${connCount} CDP target(s) active` : 'Waiting for CDP targets',
      }),
    ])
  );
  footer.appendChild(el('div', { textContent: `Active: ${plats}` }));
}

function renderHeader() {
  document.getElementById('pane-title').textContent = DICT.en.tabs[state.activeTab];
  document.getElementById('pane-subtitle').textContent = DICT.en.subtitles[state.activeTab];
  const actions = document.getElementById('pane-actions');
  actions.replaceChildren(
    el('button', {
      type: 'button',
      className: 'btn btn-primary',
      textContent: 'Sync All Targets',
      onClick: async () => {
        try {
          await api('/api/cdp/sync', { method: 'POST' });
          await refreshPlatforms();
          toast('Synced all connected AI platforms.');
        } catch (err) {
          toast(err.message);
        }
      },
    }),
    el('button', {
      type: 'button',
      className: 'btn btn-danger',
      textContent: 'Shutdown Daemon',
      onClick: async () => {
        try {
          await api('/api/daemon/shutdown', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
          toast('PrismDeck daemon shutting down cleanly.');
        } catch (err) {
          toast(err.message);
        }
      },
    })
  );
}

function renderPlatformsTab(body) {
  body.appendChild(
    el('div', { className: 'card' }, [
      el('div', { className: 'card-title' }, [
        el('span', { textContent: 'PrismDeck Companion Browser Extension (ChatGPT, Claude, Kimi, DeepSeek, Open WebUI)' }),
        el('button', {
          type: 'button',
          className: 'btn btn-primary',
          textContent: 'Copy Extension Path',
          onClick: () => {
            navigator.clipboard?.writeText(state.extensionDir || '');
            toast('Copied extension folder path! Load unpacked in chrome://extensions or edge://extensions.');
          },
        }),
      ]),
      el('p', {
        style: { margin: '0', color: '#94A3B8', fontSize: '12.5px' },
        textContent: `Folder: ${state.extensionDir || 'extension/'} — Open chrome://extensions or edge://extensions -> Enable Developer Mode -> Load Unpacked.`,
      }),
    ])
  );

  const grid = el('div', { className: 'grid-3' });
  for (const p of state.platforms) {
    let badgeClass = 'pill';
    let badgeText = 'Not installed';
    if (p.state === 'cdp-ready') {
      badgeClass = 'pill good';
      badgeText = `Glass Active (CDP :${p.cdpPorts.join(',')})`;
    } else if (p.state === 'running-no-cdp') {
      badgeClass = 'pill warn';
      badgeText = 'Running (Needs Relaunch)';
    } else if (p.state === 'web-extension' || p.state === 'browser-extension') {
      badgeClass = 'pill info';
      badgeText = 'Browser Extension Ready';
    } else if (p.installed) {
      badgeClass = 'pill';
      badgeText = 'Installed';
    }

    const card = el('div', { className: 'card', style: { padding: '14px' } }, [
      el('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' } }, [
        el('strong', { textContent: p.name }),
        el('input', {
          type: 'checkbox',
          checked: p.enabled ? 'checked' : null,
          title: 'Enable PrismDeck on this platform',
          onChange: async (e) => {
            await api(`/api/platforms/${encodeURIComponent(p.id)}/toggle`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ enabled: e.target.checked }),
            });
            await refreshAll();
            toast(`${p.name} ${e.target.checked ? 'enabled' : 'paused'}.`);
          },
        }),
      ]),
      el('div', { style: { marginBottom: '10px' } }, [el('span', { className: badgeClass, textContent: badgeText })]),
      p.exePath && !p.blocksRemoteDebugFlag
        ? el('button', {
            type: 'button',
            className: 'btn btn-primary',
            style: { width: '100%' },
            textContent: p.running ? 'Relaunch with Glass' : 'Launch with Glass',
            onClick: async () => {
              try {
                const res = await api(`/api/platforms/${encodeURIComponent(p.id)}/launch`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ restart: true }),
                });
                toast(res.ok ? `Launched ${p.name} with PrismDeck CDP.` : res.error);
                setTimeout(refreshAll, 1600);
              } catch (err) {
                toast(err.message);
              }
            },
          })
        : p.webAppUrl
          ? el('button', {
              type: 'button',
              className: 'btn btn-primary',
              style: { width: '100%' },
              textContent: p.cdpPorts?.length ? 'Open New Glass Window' : 'Launch Glass Window',
              onClick: async () => {
                try {
                  const res = await api(`/api/platforms/${encodeURIComponent(p.id)}/launch`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ webMode: true }),
                  });
                  toast(res.ok ? `Opened ${p.name} in PrismDeck Glass Window.` : (res.error || res.message));
                  setTimeout(refreshAll, 1600);
                } catch (err) {
                  toast(err.message);
                }
              },
            })
          : el('div', { style: { fontSize: '11.5px', color: '#94A3B8' }, textContent: p.webDomains?.join(', ') || 'Desktop app not detected' }),
    ]);
    grid.appendChild(card);
  }
  body.appendChild(grid);
}

function renderSearchAndThemesTab(body) {
  const cfg = state.payload.config;
  const sb = cfg.searchBar;
  const th = cfg.theme;

  const previewBorder =
    sb.borderStyle === 'minimal'
      ? '1px solid rgba(255,255,255,0.10)'
      : sb.borderStyle === 'specular'
        ? '1px solid rgba(255,255,255,0.28)'
        : sb.borderStyle === 'neon'
          ? '1px solid rgba(56,189,248,0.85)'
          : '1px solid rgba(125,211,252,0.45)';

  const previewStage = el('div', { className: 'search-preview-stage' }, [
    el(
      'div',
      {
        className: 'search-preview-bar',
        style: {
          background: `rgba(11, 16, 30, ${sb.opacity})`,
          backdropFilter: `blur(${sb.blur}px) saturate(175%)`,
          borderRadius: `${sb.radius}px`,
          border: previewBorder,
          boxShadow: `0 0 ${Math.round(sb.glowIntensity * 32)}px rgba(56,189,248,${sb.glowIntensity * 0.45}), 0 14px 34px rgba(0,0,0,0.45)`,
        },
      },
      [
        el('span', { textContent: 'Ask anything across Antigravity, ChatGPT, Claude, Kimi, Ollama…' }),
        el('span', { className: 'pill info', textContent: sb.borderStyle }),
      ]
    ),
  ]);

  body.appendChild(
    el('div', { className: 'card' }, [
      el('div', { className: 'card-title' }, [el('span', { textContent: 'Search & Prompt Bar Transparency Engine' })]),
      previewStage,
      el('div', { className: 'grid-2', style: { marginTop: '16px' } }, [
        el('div', {}, [
          makeSlider({
            label: 'Search / Prompt Bar Opacity',
            valueText: `${Math.round(sb.opacity * 100)}%`,
            min: 0.05,
            max: 0.95,
            step: 0.01,
            value: sb.opacity,
            onInput: (v, lbl) => {
              lbl.textContent = `${Math.round(v * 100)}%`;
              patchConfig({ searchBar: { opacity: v } });
            },
          }),
          makeSlider({
            label: 'Search Bar Glass Blur',
            valueText: `${sb.blur}px`,
            min: 0,
            max: 36,
            step: 1,
            value: sb.blur,
            onInput: (v, lbl) => {
              lbl.textContent = `${v}px`;
              patchConfig({ searchBar: { blur: v } });
            },
          }),
        ]),
        el('div', {}, [
          makeSlider({
            label: 'Search Bar Corner Radius',
            valueText: `${sb.radius}px`,
            min: 8,
            max: 32,
            step: 1,
            value: sb.radius,
            onInput: (v, lbl) => {
              lbl.textContent = `${v}px`;
              patchConfig({ searchBar: { radius: v } });
            },
          }),
          makeSlider({
            label: 'Prismatic Glow Intensity',
            valueText: `${Math.round(sb.glowIntensity * 100)}%`,
            min: 0,
            max: 1,
            step: 0.05,
            value: sb.glowIntensity,
            onInput: (v, lbl) => {
              lbl.textContent = `${Math.round(v * 100)}%`;
              patchConfig({ searchBar: { glowIntensity: v } });
            },
          }),
        ]),
      ]),
      el(
        'div',
        { style: { display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '6px' } },
        ['prismatic', 'specular', 'neon', 'minimal'].map((styleId) =>
          el('button', {
            type: 'button',
            className: `btn${sb.borderStyle === styleId ? ' btn-primary' : ''}`,
            textContent: `Border: ${styleId}`,
            onClick: () => patchConfig({ searchBar: { borderStyle: styleId } }),
          })
        )
      ),
    ])
  );

  body.appendChild(
    el('div', { className: 'card' }, [
      el('div', { className: 'card-title' }, [
        el('span', { textContent: 'Workspace Glass & Designer Presets (18)' }),
        el('div', { style: { display: 'flex', gap: '6px' } }, [
          ['all', 'All'],
          ['dark', 'Dark (14)'],
          ['light', 'Light (4)'],
        ].map(([f, lbl]) =>
          el('button', {
            type: 'button',
            className: `btn${state.presetFilter === f ? ' btn-primary' : ''}`,
            textContent: lbl,
            onClick: () => {
              state.presetFilter = f;
              renderAll();
            },
          })
        )),
      ]),
      el('div', { className: 'grid-2', style: { marginBottom: '12px' } }, [
        makeSlider({
          label: 'Workspace Glass Blur',
          valueText: `${th.glassBlur}px`,
          min: 0,
          max: 36,
          step: 1,
          value: th.glassBlur,
          onInput: (v, lbl) => {
            lbl.textContent = `${v}px`;
            patchConfig({ theme: { glassBlur: v } });
          },
        }),
        makeSlider({
          label: 'Panel Surface Opacity',
          valueText: `${Math.round(th.surfaceOpacity * 100)}%`,
          min: 0.12,
          max: 1,
          step: 0.02,
          value: th.surfaceOpacity,
          onInput: (v, lbl) => {
            lbl.textContent = `${Math.round(v * 100)}%`;
            patchConfig({ theme: { surfaceOpacity: v } });
          },
        }),
      ]),
      el(
        'div',
        { className: 'grid-3' },
        (state.payload.presets || [])
          .filter((p) => state.presetFilter === 'all' || p.appearance === state.presetFilter)
          .map((p) =>
            el(
              'div',
              {
                className: `preset-card${th.preset === p.id ? ' active' : ''}`,
                onClick: () => patchConfig({ theme: { preset: p.id, enabled: true } }),
              },
              [
                el(
                  'div',
                  { className: 'swatches' },
                  (p.swatches || []).map((c) => el('span', { className: 'swatch', style: { background: c } }))
                ),
                el('strong', { textContent: p.name }),
                el('div', { style: { fontSize: '11.5px', color: '#94A3B8', marginTop: '4px' }, textContent: p.description }),
              ]
            )
          )
      ),
    ])
  );
}

function uploadFile(file) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `/api/wallpapers/upload?apply=1`);
    xhr.setRequestHeader('X-Filename', encodeURIComponent(file.name));
    xhr.setRequestHeader('X-Title', encodeURIComponent(file.name.replace(/\.[^.]+$/, '')));
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable) {
        state.uploadProgress = Math.round((ev.loaded / ev.total) * 100);
        renderAll();
      }
    };
    xhr.onload = () => {
      state.uploadProgress = null;
      if (xhr.status >= 200 && xhr.status < 300) resolve(JSON.parse(xhr.responseText));
      else reject(new Error(xhr.responseText || `HTTP ${xhr.status}`));
    };
    xhr.onerror = () => {
      state.uploadProgress = null;
      reject(new Error('Upload network error'));
    };
    xhr.send(file);
  });
}

function renderWallpaperTab(body) {
  const wp = state.payload.config.wallpaper;
  const fileInput = el('input', {
    type: 'file',
    accept: '.png,.jpg,.jpeg,.webp,.gif,.avif,.bmp,.mp4,.webm,.mov,.m4v,.mkv',
    style: { display: 'none' },
    onChange: async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      try {
        const res = await uploadFile(f);
        state.payload = res.payload;
        renderAll();
        toast(`Uploaded & applied "${f.name}" across all active platforms!`);
      } catch (err) {
        toast(err.message);
      }
    },
  });

  const dropzone = el(
    'div',
    {
      className: 'dropzone',
      onClick: () => fileInput.click(),
      onDragover: (e) => {
        e.preventDefault();
        dropzone.classList.add('dragover');
      },
      onDragleave: () => dropzone.classList.remove('dragover'),
      onDrop: async (e) => {
        e.preventDefault();
        dropzone.classList.remove('dragover');
        const f = e.dataTransfer?.files?.[0];
        if (!f) return;
        try {
          const res = await uploadFile(f);
          state.payload = res.payload;
          renderAll();
          toast(`Uploaded & applied "${f.name}"!`);
        } catch (err) {
          toast(err.message);
        }
      },
    },
    [
      fileInput,
      el('strong', {
        textContent:
          state.uploadProgress !== null
            ? `Uploading… ${state.uploadProgress}%`
            : 'Drop Custom Image or Video Here (PNG, JPG, WebP, GIF, AVIF, MP4, WebM, MKV — up to 512 MiB)',
      }),
      el('div', { style: { color: '#94A3B8', fontSize: '12px', marginTop: '6px' }, textContent: 'Click to browse local media or drag & drop' }),
    ]
  );

  body.appendChild(
    el('div', { className: 'card' }, [
      el('div', { className: 'card-title' }, [
        el('span', { textContent: 'Backdrop & Windows Desktop Acrylic' }),
        el('div', { style: { display: 'flex', gap: '8px' } }, [
          el('button', {
            type: 'button',
            className: `btn${!wp.activeId || wp.activeId === '__desktop__' ? ' btn-primary' : ''}`,
            textContent: 'Use Windows Desktop Wallpaper (Acrylic)',
            onClick: () => patchConfig({ wallpaper: { enabled: true, activeId: '__desktop__' } }),
          }),
          el('button', {
            type: 'button',
            className: `btn${wp.ambientAura ? ' btn-primary' : ''}`,
            textContent: wp.ambientAura ? 'Aurora Aura: ON' : 'Aurora Aura: OFF',
            onClick: () => patchConfig({ wallpaper: { ambientAura: !wp.ambientAura } }),
          }),
        ]),
      ]),
      dropzone,
      el('div', { className: 'grid-2', style: { marginTop: '14px' } }, [
        el('div', {}, [
          makeSlider({
            label: 'Wallpaper Opacity',
            valueText: `${Math.round(wp.opacity * 100)}%`,
            min: 0.05,
            max: 1,
            step: 0.02,
            value: wp.opacity,
            onInput: (v, l) => {
              l.textContent = `${Math.round(v * 100)}%`;
              patchConfig({ wallpaper: { opacity: v } });
            },
          }),
          makeSlider({
            label: 'Wallpaper Blur',
            valueText: `${wp.blur}px`,
            min: 0,
            max: 28,
            step: 1,
            value: wp.blur,
            onInput: (v, l) => {
              l.textContent = `${v}px`;
              patchConfig({ wallpaper: { blur: v } });
            },
          }),
          makeSlider({
            label: 'Wallpaper Brightness',
            valueText: `${Math.round((wp.brightness ?? 0.96) * 100)}%`,
            min: 0.25,
            max: 1.4,
            step: 0.02,
            value: wp.brightness ?? 0.96,
            onInput: (v, l) => {
              l.textContent = `${Math.round(v * 100)}%`;
              patchConfig({ wallpaper: { brightness: v } });
            },
          }),
        ]),
        el('div', {}, [
          makeSlider({
            label: 'Matte Film Overlay',
            valueText: `${Math.round((wp.matte ?? 0.18) * 100)}%`,
            min: 0,
            max: 0.85,
            step: 0.02,
            value: wp.matte ?? 0.18,
            onInput: (v, l) => {
              l.textContent = `${Math.round(v * 100)}%`;
              patchConfig({ wallpaper: { matte: v } });
            },
          }),
          makeSlider({
            label: 'Dim Scrim',
            valueText: `${Math.round(wp.dim * 100)}%`,
            min: 0,
            max: 0.85,
            step: 0.02,
            value: wp.dim,
            onInput: (v, l) => {
              l.textContent = `${Math.round(v * 100)}%`;
              patchConfig({ wallpaper: { dim: v } });
            },
          }),
          makeSlider({
            label: 'Cinematic Vignette',
            valueText: `${Math.round(wp.vignette * 100)}%`,
            min: 0,
            max: 0.85,
            step: 0.02,
            value: wp.vignette,
            onInput: (v, l) => {
              l.textContent = `${Math.round(v * 100)}%`;
              patchConfig({ wallpaper: { vignette: v } });
            },
          }),
        ]),
      ]),
    ])
  );

  const vaultGrid = el('div', { className: 'grid-3' });
  for (const item of state.payload.vault || []) {
    const active = wp.activeId === item.id;
    vaultGrid.appendChild(
      el('div', { className: 'card', style: { padding: '12px' } }, [
        item.kind === 'video' && !item.previewRel
          ? el('video', { className: 'vault-thumb', src: `/api/wallpapers/${encodeURIComponent(item.id)}/media`, muted: '', loop: '' })
          : el('img', { className: 'vault-thumb', src: `/api/wallpapers/${encodeURIComponent(item.id)}/media?thumb=1`, alt: item.title }),
        el('strong', { textContent: item.title || item.id }),
        el('div', { style: { display: 'flex', gap: '6px', marginTop: '8px' } }, [
          el('button', {
            type: 'button',
            className: `btn${active ? ' btn-primary' : ''}`,
            style: { flex: '1' },
            textContent: active ? 'Active' : 'Apply',
            onClick: () => patchConfig({ wallpaper: { enabled: true, activeId: item.id } }),
          }),
          el('button', {
            type: 'button',
            className: 'btn btn-danger',
            textContent: 'Delete',
            onClick: async () => {
              const r = await api(`/api/wallpapers/${encodeURIComponent(item.id)}`, { method: 'DELETE' });
              state.payload = r.payload;
              renderAll();
              toast('Wallpaper removed.');
            },
          }),
        ]),
      ])
    );
  }
  body.appendChild(
    el('div', { className: 'card' }, [
      el('div', { className: 'card-title' }, [
        el('span', { textContent: `Installed Wallpapers (${(state.payload.vault || []).length})` }),
        el('button', {
          type: 'button',
          className: 'btn',
          textContent: 'Scan Wallpaper Engine',
          onClick: async () => {
            state.weScan = await api('/api/we/scan?force=1', { method: 'POST' });
            renderAll();
            toast(`Found ${(state.weScan.items || []).length} Wallpaper Engine item(s).`);
          },
        }),
      ]),
      vaultGrid,
    ])
  );
}

function renderCssTab(body) {
  if (!state.customCssDraft && state.payload?.customCss) {
    state.customCssDraft = state.payload.customCss;
  }
  const editor = el('textarea', {
    className: 'css-editor',
    value: state.customCssDraft,
    onInput: (e) => {
      state.customCssDraft = e.target.value;
    },
  });
  editor.value = state.customCssDraft;
  body.appendChild(
    el('div', { className: 'card' }, [
      el('div', { className: 'card-title' }, [
        el('span', { textContent: 'Global & Per-Platform Custom CSS' }),
        el('button', {
          type: 'button',
          className: 'btn btn-primary',
          textContent: 'Save & Hot-Reload CSS',
          onClick: async () => {
            state.payload = await api('/api/custom-css', {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ css: state.customCssDraft }),
            });
            toast('Custom CSS saved and pushed live to all platforms!');
          },
        }),
      ]),
      editor,
    ])
  );
}

function renderLifecycleTab(body) {
  const ui = state.payload.config.ui;
  const auto = state.autostart;
  body.appendChild(
    el('div', { className: 'card' }, [
      el('div', { className: 'card-title' }, [el('span', { textContent: 'Startup, Shortcuts & Clean Shutdown' })]),
      el('div', { style: { display: 'flex', flexDirection: 'column', gap: '12px' } }, [
        el('label', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } }, [
          el('span', { textContent: 'Launch PrismDeck automatically on Windows Startup (silent background daemon + CDP launcher)' }),
          el('input', {
            type: 'checkbox',
            checked: auto?.startupRegistered ? 'checked' : null,
            onChange: async (e) => {
              state.autostart = await api(e.target.checked ? '/api/autostart/enable' : '/api/autostart/disable', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: '{}',
              });
              renderAll();
              toast(e.target.checked ? 'Windows Auto-Start enabled & app shortcuts backed up + CDP-ready!' : 'Windows Auto-Start disabled & original shortcuts restored.');
            },
          }),
        ]),
        el('label', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } }, [
          el('span', { textContent: 'Close background daemon on window exit (uncheck to keep PrismDeck running in Windows Background & System Tray)' }),
          el('input', {
            type: 'checkbox',
            checked: ui.closeDaemonOnExit ? 'checked' : null,
            onChange: (e) => patchConfig({ ui: { closeDaemonOnExit: e.target.checked } }),
          }),
        ]),
        el('div', { style: { color: '#94A3B8', fontSize: '12px' } }, [
          el('div', { textContent: `Patched desktop shortcuts: ${auto?.patchedShortcuts ?? 0} / ${auto?.shortcutCount ?? 0}` }),
        ]),
        el('div', { style: { display: 'flex', gap: '10px', flexWrap: 'wrap' } }, [
          el('button', {
            type: 'button',
            className: 'btn btn-danger',
            textContent: 'Strip Injected Styles from All Targets',
            onClick: async () => {
              const out = await api('/api/cdp/remove', { method: 'POST' });
              toast(`Removed PrismDeck from ${out.removed} target(s).`);
            },
          }),
          el('button', {
            type: 'button',
            className: 'btn',
            textContent: 'Reset All Settings to Defaults',
            onClick: async () => {
              state.payload = await api('/api/config/reset', { method: 'POST' });
              renderAll();
              toast('Settings reset to defaults.');
            },
          }),
        ]),
      ]),
    ])
  );
}

function renderAll() {
  if (!state.payload) return;
  renderSidebar();
  renderHeader();
  const body = document.getElementById('tab-body');
  body.replaceChildren();
  if (state.activeTab === 'platforms') renderPlatformsTab(body);
  else if (state.activeTab === 'search') renderSearchAndThemesTab(body);
  else if (state.activeTab === 'wallpaper') renderWallpaperTab(body);
  else if (state.activeTab === 'css') renderCssTab(body);
  else renderLifecycleTab(body);
}

async function refreshPlatforms() {
  const res = await api('/api/platforms');
  state.platforms = res.platforms || [];
  state.extensionDir = res.extensionDir || '';
}

async function refreshAll() {
  const [payload, platRes, autoRes] = await Promise.all([
    api('/api/runtime/payload'),
    api('/api/platforms'),
    api('/api/autostart'),
  ]);
  state.payload = payload;
  state.platforms = platRes.platforms || [];
  state.extensionDir = platRes.extensionDir || '';
  state.autostart = autoRes;
  renderAll();
}

refreshAll().catch((err) => toast(err.message));

const evSource = new EventSource('/api/events');
evSource.addEventListener('config-updated', () => refreshAll().catch(() => {}));
evSource.addEventListener('vault-updated', () => refreshAll().catch(() => {}));
