import { startPrismDaemon } from '../sidecars/daemon/main.mjs';
import { shutdownDaemon } from '../src/autostart/windows-autostart.mjs';
import { launchNativeDesktopStudio } from '../src/desktop/native-app.mjs';

const args = process.argv.slice(2);
const portArg = args.find((a) => a.startsWith('--port='))?.slice(7) || (args.includes('--port') ? args[args.indexOf('--port') + 1] : null);
const port = Number(portArg) || 19430;

if (args.includes('--shutdown')) {
  const res = await shutdownDaemon(port, { removeInjected: args.includes('--clean') });
  console.log(JSON.stringify(res));
  process.exit(res.ok ? 0 : 1);
}

process.on('uncaughtException', (err) => {
  console.error('[PrismDeck Studio] Non-fatal uncaughtException:', err?.message || err);
});
process.on('unhandledRejection', (err) => {
  console.error('[PrismDeck Studio] Non-fatal unhandledRejection:', err?.message || err);
});

const daemon = await startPrismDaemon({ port });
console.log(`[PrismDeck Studio] Active at ${daemon.listenInfo.url}`);
if (args.includes('--open')) {
  await launchNativeDesktopStudio({ studioUrl: daemon.listenInfo.url, dataDir: daemon.store.paths.dataDir });
}
