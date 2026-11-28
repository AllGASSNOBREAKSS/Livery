import { PrismInjector } from '../src/cdp/injector.mjs';
import { discoverAllCdpEndpoints } from '../src/cdp/transport.mjs';

const injector = new PrismInjector();
const endpoints = await discoverAllCdpEndpoints();
const removed = await injector.removeFromAllEndpoints(endpoints);
console.log(JSON.stringify({ ok: true, removed, endpoints: endpoints.length }, null, 2));
