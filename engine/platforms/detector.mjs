import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { discoverAllCdpEndpoints } from '../cdp/transport.mjs';
import { resolveDataDir } from '../config/paths.mjs';
import { buildPlatformDefinitions, getPlatformById } from './registry.mjs';

const execFileAsync = promisify(execFile);

export function findChromiumGlassBrowser(env = process.env) {
  if (process.platform !== 'win32') return null;
  const pf86 = env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
  const pf = env.ProgramFiles || 'C:\\Program Files';
  const localApp = env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const candidates = [
    path.join(pf86, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    path.join(pf, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    path.join(pf, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    path.join(pf86, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    path.join(localApp, 'Google', 'Chrome', 'Application', 'chrome.exe'),
  ];
  for (const cand of candidates) {
    if (cand && fs.existsSync(cand)) return cand;
  }
  return null;
}

function expandGlobSimple(pattern) {
  if (!pattern || !pattern.includes('*')) {
    return fs.existsSync(pattern) ? [pattern] : [];
  }
  const parts = path.resolve(pattern).split(path.sep);
  let roots = [''];
  if (/^[a-zA-Z]:$/.test(parts[0])) {
    roots = [parts[0] + path.sep];
    parts.shift();
  }
  for (const seg of parts) {
    if (!seg) continue;
    const next = [];
    if (!seg.includes('*')) {
      for (const r of roots) {
        const cand = path.join(r, seg);
        if (fs.existsSync(cand)) next.push(cand);
      }
    } else {
      const regex = new RegExp(`^${seg.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`, 'i');
      for (const r of roots) {
        try {
          for (const entry of fs.readdirSync(r)) {
            if (regex.test(entry)) {
              next.push(path.join(r, entry));
            }
          }
        } catch {
          // Ignore unreadable folders
        }
      }
    }
    roots = next;
    if (roots.length === 0) break;
  }
  return roots;
}

export function resolvePlatformExecutable(platformDef) {
  if (!platformDef) return null;
  for (const cand of platformDef.exeCandidates || []) {
    try {
      if (cand && fs.existsSync(cand)) return cand;
    } catch {
      // Ignore
    }
    try {
      if (cand && fs.lstatSync(cand)) return cand;
    } catch {
      // Ignore
    }
  }
  for (const globPattern of platformDef.exeGlobs || []) {
    try {
      const hits = expandGlobSimple(globPattern);
      if (hits.length > 0) return hits[hits.length - 1];
    } catch {
      // Ignore
    }
  }
  return null;
}

export function resolvePlatformPortFiles(platformDef) {
  if (!platformDef) return [];
  const list = [...(platformDef.activePortFiles || [])];
  for (const globPattern of platformDef.msixGlobs || []) {
    for (const hit of expandGlobSimple(globPattern)) {
      list.push(hit);
    }
  }
  const seen = new Set();
  return list.filter((p) => {
    const key = process.platform === 'win32' ? path.resolve(p).toLowerCase() : path.resolve(p);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

async function listRunningWindowsProcessNames() {
  if (process.platform !== 'win32') return new Set();
  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        'Get-Process | Select-Object -ExpandProperty ProcessName -Unique',
      ],
      { windowsHide: true, timeout: 4000, maxBuffer: 1024 * 1024 }
    );
    const set = new Set();
    for (const line of String(stdout || '').split(/\r?\n/)) {
      const name = line.trim().toLowerCase();
      if (name) set.add(name);
    }
    return set;
  } catch {
    return new Set();
  }
}

/**
 * Probes all registered AI platforms for installation, running state, and live CDP readiness.
 */
export async function detectAllPlatforms(options = {}) {
  const defs = options.definitions || buildPlatformDefinitions(options.env || process.env);
  const endpoints = options.endpoints || (await discoverAllCdpEndpoints(options));
  const runningProcs = options.runningProcesses || (await listRunningWindowsProcessNames());
  const endpointByPlatform = new Map();
  for (const ep of endpoints) {
    if (!endpointByPlatform.has(ep.platformId)) {
      endpointByPlatform.set(ep.platformId, []);
    }
    endpointByPlatform.get(ep.platformId).push(ep);
  }

  return defs.map((def) => {
    const exePath = resolvePlatformExecutable(def);
    const portFiles = resolvePlatformPortFiles(def);
    const eps = endpointByPlatform.get(def.id) || [];
    const isRunning = (def.processNames || []).some((pn) => {
      const base = pn.replace(/\.exe$/i, '').toLowerCase();
      return runningProcs.has(base);
    });

    let state = 'not-installed';
    if (eps.length > 0) {
      state = 'cdp-ready';
    } else if (isRunning) {
      state = def.transport === 'browser-extension' ? 'browser-extension' : 'running-no-cdp';
    } else if (exePath) {
      state = 'installed';
    } else if (def.webDomains?.length > 0) {
      state = 'web-extension';
    }

    return {
      id: def.id,
      name: def.name,
      category: def.category,
      brandColor: def.brandColor,
      transport: def.transport,
      blocksRemoteDebugFlag: Boolean(def.blocksRemoteDebugFlag),
      webAppUrl: def.webAppUrl || '',
      installed: Boolean(exePath),
      exePath,
      portFiles,
      running: isRunning,
      cdpPorts: eps.map((e) => e.port),
      webDomains: def.webDomains,
      defaultDebugPort: def.defaultDebugPort,
      state,
    };
  });
}

/**
 * Launches (or relaunches with CDP enabled) a supported AI desktop platform cleanly.
 * Uses official --remote-debugging-port for Electron apps, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS for Ollama,
 * or a dedicated Chromium Glass App (--app=<url> --remote-debugging-port=0) when native apps block debug flags or are web dashboards.
 */
export async function launchPlatformWithCdp(platformId, options = {}) {
  const def = getPlatformById(platformId);
  if (!def) {
    return { ok: false, error: `Unknown platform: ${platformId}` };
  }
  const exePath = resolvePlatformExecutable(def);
  if (def.blocksRemoteDebugFlag && options.webMode !== true) {
    if (!exePath) return { ok: false, error: `${def.name} Desktop is not installed.${def.webAppUrl ? ' Choose Open web Glass window explicitly to use the web app.' : ''}` };
    // These native builds reject debugging switches; never restart them or redirect to the web.
    // MSIX aliases can start Electron in the background without activating its window.
    // Let Windows activate the registered desktop app, as the Start-menu shortcut does.
    const packaged = process.platform === 'win32' && def.windowsAppId && /\\WindowsApps\\/i.test(exePath);
    const child = packaged
      ? spawn('explorer.exe', [`shell:AppsFolder\\${def.windowsAppId}`], { detached: true, stdio: 'ignore', windowsHide: false })
      : spawn(exePath, [], { cwd: path.dirname(exePath), detached: true, stdio: 'ignore', windowsHide: false });
    child.unref();
    return { ok: true, mode: 'native-unmodified', platformId, message: `Opened your installed ${def.name} dashboard. Native ${def.name} does not support runtime theming.` };
  }
  const useWebGlass =
    options.webMode === true ||
    (!exePath && Boolean(def.webAppUrl));

  if (useWebGlass && def.webAppUrl) {
    const browserExe = findChromiumGlassBrowser();
    if (!browserExe) {
      return {
        ok: true,
        mode: 'web',
        platformId,
        url: def.webAppUrl,
        message: `${def.name} web glass requires Edge/Chrome or the Livery Companion browser extension.`,
      };
    }
    const dataDir = resolveDataDir(options);
    const profileDir = path.join(dataDir, 'web-profiles', def.id);
    fs.mkdirSync(profileDir, { recursive: true });
    const child = spawn(
      browserExe,
      [
        `--app=${def.webAppUrl}`,
        `--user-data-dir=${profileDir}`,
        '--remote-debugging-port=0',
        '--no-first-run',
        '--no-default-browser-check',
      ],
      {
        cwd: path.dirname(browserExe),
        detached: true,
        stdio: 'ignore',
        windowsHide: false,
      }
    );
    child.unref?.();
    return {
      ok: true,
      mode: 'chromium-glass-app',
      platformId: def.id,
      name: def.name,
      url: def.webAppUrl,
      exePath: browserExe,
      profileDir,
      pid: child.pid || null,
    };
  }

  if (!exePath) {
    if (def.webDomains?.length > 0) {
      return {
        ok: true,
        mode: 'web',
        platformId,
        url: `https://${def.webDomains[0]}`,
        message: `${def.name} is a web dashboard — use the Livery Companion browser extension.`,
      };
    }
    return { ok: false, error: `${def.name} executable not found on this system.` };
  }

  const restartIfRunning = options.restart !== false;
  if (restartIfRunning && process.platform === 'win32' && def.processNames?.length > 0) {
    // CLI tools share names with desktop apps (codex.exe, opencode.exe, claude.exe).
    // An approved desktop restart must target only the installed desktop executable paths.
    const desktopPaths = [...new Set([exePath,
      ...(def.exeCandidates || []).filter(p => fs.existsSync(p)),
      ...(def.exeGlobs || []).flatMap(expandGlobSimple),
    ].filter(Boolean))];
    const psStop = "$desktopPaths = ConvertFrom-Json ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($env:LIVERY_RESTART_PATHS))); Get-Process | Where-Object { $_.Path -and $desktopPaths -contains $_.Path } | Stop-Process -Force -ErrorAction SilentlyContinue; foreach ($n in ($env:LIVERY_RESTART_NAMES -split ',')) { if ($n) { Get-Process -Name $n -ErrorAction SilentlyContinue | Where-Object { -not $_.Path -or $_.Path -like '*\\WindowsApps\\*' } | Stop-Process -Force -ErrorAction SilentlyContinue } }";
    // Packaged (WindowsApps) apps hide their path from other processes, so they are also matched by name.
    const packaged = Boolean(def.windowsAppId) || (def.exeGlobs || []).some((g) => /WindowsApps/i.test(g));
    const restartNames = packaged ? def.processNames.filter((n) => /\.exe$/i.test(n)).map((n) => n.replace(/\.exe$/i, '')).join(',') : '';
    try {
      await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', psStop], {
        windowsHide: true,
        env: { ...process.env, LIVERY_RESTART_PATHS: Buffer.from(JSON.stringify(desktopPaths)).toString('base64'), LIVERY_RESTART_NAMES: restartNames },
        timeout: 6000,
      });
    } catch {
      // Non-fatal if process already exited
    }
    // Single-instance apps (ChatGPT) hand a new launch to a copy that is still shutting down, which
    // drops Livery's connection flag. Wait until every copy has really exited (up to 8 s).
    // Only the app's own desktop exe (a CLI that shares a name, such as codex.exe, must not delay this).
    const names = new Set(desktopPaths.map((p) => path.basename(p).toLowerCase()).filter((n) => !/-desktop\.exe$/.test(n)));
    if (packaged && def.processNames?.[0]) names.add(def.processNames[0].toLowerCase());
    for (let i = 0; i < 32; i++) {
      const out = await execFileAsync('tasklist.exe', ['/FO', 'CSV', '/NH'], { windowsHide: true, timeout: 5000 }).then((r) => String(r.stdout || r), () => '');
      const alive = out.split(/\r?\n/).some((l) => { const m = /^"([^"]+)"/.exec(l); return m && names.has(m[1].toLowerCase()); });
      if (!alive) break;
      await new Promise((r) => setTimeout(r, 250));
    }
    await new Promise((r) => setTimeout(r, 400));
  }

  const spawnEnv = { ...process.env };
  let spawnArgs = [];
  if (def.transport === 'webview2-cdp') {
    const port = def.defaultDebugPort || 9229;
    spawnEnv.WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = `--remote-debugging-port=${port}`;
  } else if (def.defaultDebugPort && Number(def.defaultDebugPort) >= 1024) {
    spawnArgs = [`--remote-debugging-port=${def.defaultDebugPort}`];
  } else {
    spawnArgs = ['--remote-debugging-port=0'];
  }

  const isWinAppsAlias = /\\Microsoft\\WindowsApps\\[^\\]+\.exe$/i.test(exePath);
  const child = isWinAppsAlias
    ? spawn('cmd.exe', ['/c', 'start', '', exePath, ...spawnArgs], {
        env: spawnEnv,
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
      })
    : spawn(exePath, spawnArgs, {
        cwd: path.dirname(exePath),
        env: spawnEnv,
        detached: true,
        stdio: 'ignore',
        windowsHide: false,
      });
  child.unref?.();

  return {
    ok: true,
    mode: def.transport,
    platformId: def.id,
    name: def.name,
    exePath,
    pid: child.pid || null,
  };
}
