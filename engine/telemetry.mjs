/**
 * Anonymous usage stats, opt-out in Settings → Privacy (shown in the Terms of use).
 * Sends at most one tiny JSON request per day: { id: random install id, v: version, os, event }.
 * Never sends chats, prompts, keys, account or subscription data, file names or app content.
 *
 * The endpoint is LIVERY_TELEMETRY_URL (environment) or TELEMETRY_URL below; empty = disabled.
 * Downloads are counted separately from GitHub release download counts (scripts/download-stats.mjs).
 */
const TELEMETRY_URL = '';
const DAY = 24 * 60 * 60 * 1000;

export function startTelemetry({ config, version, log }) {
  const url = process.env.LIVERY_TELEMETRY_URL || TELEMETRY_URL;
  let timer = null;
  let last = 0;
  const ping = async (event) => {
    const cfg = config();
    if (!url || !/^https:\/\//.test(url) || cfg.settings?.telemetry === false || !cfg.settings?.termsAccepted || !cfg.settings?.installId) return;
    if (Date.now() - last < DAY - 60000 && event === 'active') return;
    last = Date.now();
    try {
      await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: cfg.settings.installId, v: version, os: 'windows', event }), signal: AbortSignal.timeout(8000) });
    } catch (e) {
      log?.info?.(`telemetry skipped: ${e.message}`);
    }
  };
  const first = setTimeout(() => void ping('active'), 60000);
  first.unref?.();
  timer = setInterval(() => void ping('active'), 6 * 60 * 60 * 1000);
  timer.unref?.();
  return { stop: () => { clearTimeout(first); clearInterval(timer); }, ping };
}
