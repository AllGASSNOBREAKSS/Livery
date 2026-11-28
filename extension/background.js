const STUDIO_URL = 'http://127.0.0.1:19430';
let cachedMediaKey = '';
let cachedMediaDataUrl = '';

async function blobToDataUrl(blob) {
  const buf = await blob.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return `data:${blob.type || 'application/octet-stream'};base64,${btoa(binary)}`;
}

async function fetchStudioPayload() {
  const res = await fetch(`${STUDIO_URL}/api/runtime/payload`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const payload = await res.json();

  if (payload?.config?.wallpaper?.enabled) {
    const activeId = payload.config.wallpaper.activeId;
    const isDesktop = !activeId || activeId === '__desktop__';
    let mediaUrl = '';
    let mediaKey = '';

    if (isDesktop && payload.desktopWallpaper?.available) {
      mediaKey = `desktop:${payload.desktopWallpaper.versionKey}`;
      mediaUrl = `${STUDIO_URL}/api/desktop-wallpaper?v=${encodeURIComponent(payload.desktopWallpaper.versionKey)}`;
    } else if (!isDesktop) {
      const item = (payload.vault || []).find((w) => w.id === activeId);
      if (item && item.kind === 'image' && item.mediaRel) {
        mediaKey = `${item.id}:${item.mediaRel}:${item.sizeBytes || 0}`;
        mediaUrl = `${STUDIO_URL}/api/wallpapers/${encodeURIComponent(item.id)}/media`;
      }
    }

    if (mediaKey && mediaUrl) {
      if (cachedMediaKey !== mediaKey) {
        try {
          const mediaRes = await fetch(mediaUrl);
          if (mediaRes.ok) {
            const blob = await mediaRes.blob();
            if (blob.size <= 12 * 1024 * 1024) {
              cachedMediaDataUrl = await blobToDataUrl(blob);
              cachedMediaKey = mediaKey;
            }
          }
        } catch {
          // Ignore media fetch failure
        }
      }
      if (cachedMediaKey === mediaKey && cachedMediaDataUrl) {
        payload.inlineMediaDataUrl = cachedMediaDataUrl;
        payload.inlineMediaKey = cachedMediaKey;
      }
    }
  }

  await chrome.storage.local.set({ prismdeckPayload: payload, prismdeckConnected: true });
  const tabs = await chrome.tabs.query({});
  for (const tab of tabs) {
    if (!tab.id) continue;
    chrome.tabs.sendMessage(tab.id, { type: 'PRISMDECK_UPDATE', payload }).catch(() => {});
  }
  return payload;
}

async function syncSafely() {
  try {
    await fetchStudioPayload();
  } catch {
    await chrome.storage.local.set({ prismdeckConnected: false });
  }
}

chrome.runtime.onInstalled.addListener(syncSafely);
chrome.runtime.onStartup.addListener(syncSafely);

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === 'PRISMDECK_REQUEST_SYNC') {
    fetchStudioPayload()
      .then((payload) => sendResponse({ ok: true, payload }))
      .catch((err) => sendResponse({ ok: false, error: err.message }));
    return true;
  }
  if (msg?.type === 'PRISMDECK_PATCH_CONFIG') {
    fetch(`${STUDIO_URL}/api/config`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(msg.patch || {}),
    })
      .then(() => fetchStudioPayload())
      .then((payload) => sendResponse({ ok: true, payload }))
      .catch((err) => sendResponse({ ok: false, error: err.message }));
    return true;
  }
  return false;
});

setInterval(syncSafely, 4000);
syncSafely();
