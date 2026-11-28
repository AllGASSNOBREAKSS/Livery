import {
  disableAutostart,
  enableAutostart,
  ensureDaemonRunning,
  getAutostartStatus,
} from '../src/autostart/windows-autostart.mjs';

const args = process.argv.slice(2);
const cmd = args[0] || 'status';
const jsonOut = args.includes('--json');
const hookJson = args.includes('--hook-json');

let res;
if (cmd === 'install' || cmd === 'enable') {
  res = await enableAutostart();
} else if (cmd === 'uninstall' || cmd === 'disable') {
  res = await disableAutostart();
} else if (cmd === 'ensure-running') {
  res = await ensureDaemonRunning();
} else {
  res = await getAutostartStatus();
}

if (hookJson) {
  console.log('{}');
} else if (jsonOut) {
  console.log(JSON.stringify(res, null, 2));
} else {
  console.log(JSON.stringify(res, null, 2));
}
