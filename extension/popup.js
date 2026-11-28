const statusPill = document.getElementById('status-pill');
const sbSlider = document.getElementById('sb-opacity');
const sbVal = document.getElementById('sb-val');
const wpSlider = document.getElementById('wp-opacity');
const wpVal = document.getElementById('wp-val');

function hydrate(payload) {
  if (!payload?.config) return;
  statusPill.textContent = 'Synced';
  statusPill.classList.remove('off');
  const sbOp = payload.config.searchBar?.opacity ?? 0.34;
  const wpOp = payload.config.wallpaper?.opacity ?? 0.74;
  sbSlider.value = String(sbOp);
  sbVal.textContent = `${Math.round(sbOp * 100)}%`;
  wpSlider.value = String(wpOp);
  wpVal.textContent = `${Math.round(wpOp * 100)}%`;
}

chrome.runtime.sendMessage({ type: 'PRISMDECK_REQUEST_SYNC' }, (res) => {
  if (res?.ok && res.payload) hydrate(res.payload);
  else statusPill.textContent = 'Start PrismDeck';
});

sbSlider.addEventListener('input', () => {
  const v = Number(sbSlider.value);
  sbVal.textContent = `${Math.round(v * 100)}%`;
  chrome.runtime.sendMessage({ type: 'PRISMDECK_PATCH_CONFIG', patch: { searchBar: { opacity: v } } });
});

wpSlider.addEventListener('input', () => {
  const v = Number(wpSlider.value);
  wpVal.textContent = `${Math.round(v * 100)}%`;
  chrome.runtime.sendMessage({ type: 'PRISMDECK_PATCH_CONFIG', patch: { wallpaper: { opacity: v } } });
});

document.getElementById('open-studio').addEventListener('click', () => {
  chrome.tabs.create({ url: 'http://127.0.0.1:19430' });
});
