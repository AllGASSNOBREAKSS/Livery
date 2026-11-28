import { LiveryInjector } from '../cdp/injector.mjs';
import { discoverAllCdpEndpoints } from '../cdp/transport.mjs';

const injector = new LiveryInjector();
const endpoints = await discoverAllCdpEndpoints();
const removed = await injector.removeFromAllEndpoints(endpoints);
console.log(JSON.stringify({ ok: true, removed, endpoints: endpoints.length }, null, 2));
