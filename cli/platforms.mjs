import { detectAllPlatforms, launchPlatformWithCdp } from '../src/platforms/detector.mjs';

const args = process.argv.slice(2);
if (args[0] === 'launch' && args[1]) {
  const out = await launchPlatformWithCdp(args[1], { restart: !args.includes('--no-restart') });
  console.log(JSON.stringify(out, null, 2));
  process.exit(out.ok ? 0 : 1);
}
const list = await detectAllPlatforms();
console.log(JSON.stringify(list, null, 2));
