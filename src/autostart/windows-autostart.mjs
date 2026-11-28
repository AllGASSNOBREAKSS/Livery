import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { resolveDataDir } from '../config/paths.mjs';
import { atomicWriteFile } from '../config/store.mjs';
import { buildPlatformDefinitions } from '../platforms/registry.mjs';

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const DEFAULT_REPO_ROOT = path.resolve(__dirname, '..', '..');

export const DEFAULT_REGISTRY_PATH = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
export const DEFAULT_REGISTRY_VALUE_NAME = 'PrismDeck';
export const DEFAULT_STARTUP_SHORTCUT_NAME = 'PrismDeck.lnk';
export const CDP_ARG_FLAG = '--remote-debugging-port=0';
const CDP_ARG_RE = /(?:^|\s)--remote-debugging-port(?:=(\d+)|\s+(\d+))?(?=\s|$)/i;
const LOCK_FRESH_MS = 5000;

function normalizePathKey(p) {
  return path.resolve(String(p || '')).toLowerCase();
}

export function hasRemoteDebuggingFlag(argsText) {
  return CDP_ARG_RE.test(String(argsText || ''));
}

export function hasCustomNonZeroCdpPort(argsText) {
  const m = CDP_ARG_RE.exec(String(argsText || ''));
  if (!m) return false;
  const port = Number(m[1] ?? m[2] ?? 0);
  return Number.isInteger(port) && port > 0;
}

export function ensureCdpArgument(argsText) {
  const raw = String(argsText || '').trim();
  if (hasRemoteDebuggingFlag(raw)) {
    return { arguments: raw, changed: false };
  }
  return {
    arguments: raw ? `${raw} ${CDP_ARG_FLAG}` : CDP_ARG_FLAG,
    changed: true,
  };
}

export function getLockFilePath(dataDir) {
  return path.join(path.resolve(dataDir), 'prismdeck.lock');
}

export function getShortcutBackupPath(dataDir) {
  return path.join(path.resolve(dataDir), 'backups', 'autostart-shortcuts.json');
}

export function isPidAlive(pid) {
  const num = Number(pid);
  if (!Number.isInteger(num) || num <= 0) return false;
  try {
    process.kill(num, 0);
    return true;
  } catch (err) {
    return Boolean(err && err.code === 'EPERM');
  }
}

export function readDaemonLock(dataDir) {
  const lockPath = getLockFilePath(dataDir);
  if (!fs.existsSync(lockPath)) return null;
  try {
    const raw = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
    if (!raw || typeof raw !== 'object') return null;
    const pid = Number(raw.pid);
    const port = Number(raw.port);
    return {
      pid: Number.isInteger(pid) && pid > 0 ? pid : null,
      port: Number.isInteger(port) && port > 0 ? port : null,
      studioUrl: typeof raw.studioUrl === 'string' ? raw.studioUrl : null,
      startedAt: typeof raw.startedAt === 'string' ? raw.startedAt : null,
      lockPath,
    };
  } catch {
    return null;
  }
}

export function isDaemonLockActive(dataDir) {
  const lock = readDaemonLock(dataDir);
  return Boolean(lock && lock.pid && isPidAlive(lock.pid));
}

export function acquireDaemonLock({ dataDir, port, studioUrl, pid = process.pid }) {
  const lockPath = getLockFilePath(dataDir);
  const payload = {
    pid,
    port: Number(port) || null,
    studioUrl: studioUrl || (port ? `http://127.0.0.1:${port}` : null),
    startedAt: new Date().toISOString(),
  };
  atomicWriteFile(lockPath, `${JSON.stringify(payload, null, 2)}\n`);

  let released = false;
  return () => {
    if (released) return;
    released = true;
    releaseDaemonLock(dataDir, pid);
  };
}

export function releaseDaemonLock(dataDir, pid = process.pid) {
  const lockPath = getLockFilePath(dataDir);
  if (!fs.existsSync(lockPath)) return false;
  const current = readDaemonLock(dataDir);
  if (current && current.pid && pid && current.pid !== pid) return false;
  try {
    fs.rmSync(lockPath, { force: true });
    return true;
  } catch {
    return false;
  }
}

export async function checkDaemonHealth(port, options = {}) {
  const numericPort = Number(port);
  if (!Number.isInteger(numericPort) || numericPort <= 0 || numericPort > 65535) {
    return { healthy: false, port: null, studioUrl: null };
  }
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? 600;
  const baseUrl = `http://127.0.0.1:${numericPort}`;
  try {
    const res = await fetchImpl(`${baseUrl}/api/health`, {
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return { healthy: false, port: numericPort, studioUrl: baseUrl };
    const data = await res.json();
    if (data && data.ok === true) {
      return {
        healthy: true,
        port: numericPort,
        studioUrl: data.studioUrl || baseUrl,
        data,
      };
    }
    return { healthy: false, port: numericPort, studioUrl: baseUrl };
  } catch {
    return { healthy: false, port: numericPort, studioUrl: baseUrl };
  }
}

export async function triggerDaemonBurst(portOrUrl, options = {}) {
  const baseUrl =
    typeof portOrUrl === 'string' && /^https?:\/\//i.test(portOrUrl)
      ? portOrUrl.replace(/\/+$/, '')
      : `http://127.0.0.1:${Number(portOrUrl)}`;
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? 350;
  try {
    const res = await fetchImpl(`${baseUrl}/api/cdp/burst`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        durationMs: options.durationMs ?? 5000,
        reason: options.reason || 'launcher-wake',
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return { ok: false, triggered: false, status: res.status };
    const data = await res.json().catch(() => ({}));
    return { ok: true, triggered: true, data };
  } catch {
    return { ok: false, triggered: false };
  }
}

export async function shutdownDaemon(port = 19430, options = {}) {
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const baseUrl = `http://127.0.0.1:${Number(port)}`;
  try {
    const res = await fetchImpl(`${baseUrl}/api/daemon/shutdown`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ removeInjected: Boolean(options.removeInjected) }),
      signal: AbortSignal.timeout(options.timeoutMs ?? 2000),
    });
    return { ok: res.ok, status: res.status };
  } catch {
    return { ok: false };
  }
}

export async function checkExistingInstance(options = {}) {
  const dataDir = resolveDataDir(options);
  const requestedPort = Number(options.port || 0);
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? 500;
  const selfPid = options.selfPid ?? process.pid;

  const lock = readDaemonLock(dataDir);
  if (lock) {
    const alive = lock.pid ? isPidAlive(lock.pid) : false;
    if (!alive) {
      try {
        fs.rmSync(lock.lockPath, { force: true });
      } catch {
        // Non-fatal
      }
    } else if (lock.pid !== selfPid) {
      const candidatePort = lock.port || requestedPort;
      if (candidatePort > 0) {
        const health = await checkDaemonHealth(candidatePort, { fetchImpl, timeoutMs });
        if (health.healthy) {
          return {
            running: true,
            reason: 'healthy-locked',
            pid: lock.pid,
            port: health.port,
            studioUrl: health.studioUrl,
          };
        }
      }
      const startedMs = lock.startedAt ? Date.parse(lock.startedAt) : 0;
      if (Number.isFinite(startedMs) && startedMs > 0 && Date.now() - startedMs < LOCK_FRESH_MS) {
        return {
          running: true,
          reason: 'lock-pid-alive',
          pid: lock.pid,
          port: lock.port || requestedPort || null,
          studioUrl: lock.studioUrl || (requestedPort ? `http://127.0.0.1:${requestedPort}` : null),
        };
      }
    }
  }

  if (requestedPort > 0) {
    const health = await checkDaemonHealth(requestedPort, { fetchImpl, timeoutMs });
    if (health.healthy) {
      return {
        running: true,
        reason: 'healthy-http',
        pid: lock?.pid && isPidAlive(lock.pid) ? lock.pid : null,
        port: health.port,
        studioUrl: health.studioUrl,
      };
    }
  }

  return { running: false, reason: 'not-running', pid: null, port: null, studioUrl: null };
}

function escapeVbsString(value) {
  return String(value || '').replace(/"/g, '""');
}

export function buildSilentVbsContent(options = {}) {
  const defaultNode = 'C:\\Program Files\\nodejs\\node.exe';
  const preferredNode =
    options.nodeExe ||
    (process.platform === 'win32' && /node\.exe$/i.test(process.execPath) ? process.execPath : defaultNode);
  const escapedNode = escapeVbsString(preferredNode);

  return [
    "' PrismDeck - Silent Interactive Desktop Launcher",
    'Option Explicit',
    'Dim shell, fso, repoDir, studioScript, nodeExe, cmd, arg, extraArgs',
    'Set shell = CreateObject("WScript.Shell")',
    'Set fso = CreateObject("Scripting.FileSystemObject")',
    'repoDir = fso.GetParentFolderName(WScript.ScriptFullName)',
    'studioScript = fso.BuildPath(repoDir, "cli\\studio.mjs")',
    'nodeExe = "node.exe"',
    `If fso.FileExists("${escapedNode}") Then`,
    `  nodeExe = "${escapedNode}"`,
    `ElseIf fso.FileExists("${defaultNode}") Then`,
    `  nodeExe = "${defaultNode}"`,
    'End If',
    'extraArgs = ""',
    'For Each arg In WScript.Arguments',
    '  extraArgs = extraArgs & " """ & Replace(arg, """", """""") & """"',
    'Next',
    'cmd = """" & nodeExe & """ """ & studioScript & """" & extraArgs',
    'shell.Run cmd, 0, False',
    '',
  ].join('\r\n');
}

export function buildDualLaunchVbsContent(options = {}) {
  const defaultNode = 'C:\\Program Files\\nodejs\\node.exe';
  const preferredNode =
    options.nodeExe ||
    (process.platform === 'win32' && /node\.exe$/i.test(process.execPath) ? process.execPath : defaultNode);
  const escapedNode = escapeVbsString(preferredNode);

  return [
    "' PrismDeck - Dual App + Enhancer Silent Launcher",
    'Option Explicit',
    'Dim shell, fso, repoDir, silentVbs, nodeExe, i, cur, appExe, appArgs, appMode, cmd, wshArgs',
    'Set shell = CreateObject("WScript.Shell")',
    'Set fso = CreateObject("Scripting.FileSystemObject")',
    'repoDir = fso.GetParentFolderName(WScript.ScriptFullName)',
    'silentVbs = fso.BuildPath(repoDir, "start-prismdeck-silent.vbs")',
    'nodeExe = "node.exe"',
    `If fso.FileExists("${escapedNode}") Then nodeExe = "${escapedNode}"`,
    'appExe = "" : appArgs = "" : appMode = "electron"',
    'Set wshArgs = WScript.Arguments',
    'i = 0',
    'Do While i < wshArgs.Count',
    '  cur = wshArgs(i)',
    '  If cur = "--exe" And i + 1 < wshArgs.Count Then',
    '    appExe = wshArgs(i + 1) : i = i + 2',
    '  ElseIf cur = "--webview2-port" And i + 1 < wshArgs.Count Then',
    '    appMode = "webview2" : shell.Environment("PROCESS")("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS") = "--remote-debugging-port=" & wshArgs(i + 1) : i = i + 2',
    '  Else',
    '    If appArgs <> "" Then appArgs = appArgs & " "',
    '    If InStr(cur, " ") > 0 Then appArgs = appArgs & """" & cur & """" Else appArgs = appArgs & cur',
    '    i = i + 1',
    '  End If',
    'Loop',
    'If fso.FileExists(silentVbs) Then shell.Run "wscript.exe //B //NoLogo """ & silentVbs & """", 0, False',
    'If appExe <> "" Then',
    '  If appMode = "electron" And InStr(1, appArgs, "--remote-debugging-port", 1) = 0 Then',
    '    If appArgs <> "" Then appArgs = appArgs & " "',
    '    appArgs = appArgs & "--remote-debugging-port=0"',
    '  End If',
    '  cmd = """" & appExe & """"',
    '  If appArgs <> "" Then cmd = cmd & " " & appArgs',
    '  shell.Run cmd, 1, False',
    'End If',
    '',
  ].join('\r\n');
}

export function getWscriptPath(env = process.env) {
  const sysRoot = env.SystemRoot || 'C:\\Windows';
  return path.join(sysRoot, 'System32', 'wscript.exe');
}

export function buildStartupCommand(vbsPath, env = process.env) {
  return `"${getWscriptPath(env)}" //B //NoLogo "${path.resolve(vbsPath)}"`;
}

export function ensureSilentLauncherFiles(options = {}) {
  const repoRoot = path.resolve(options.repoRoot || DEFAULT_REPO_ROOT);
  const vbsPath = path.join(repoRoot, 'start-prismdeck-silent.vbs');
  const dualVbsPath = path.join(repoRoot, 'launch-with-prismdeck.vbs');
  fs.writeFileSync(vbsPath, buildSilentVbsContent(options), 'utf8');
  fs.writeFileSync(dualVbsPath, buildDualLaunchVbsContent(options), 'utf8');
  return { vbsPath, dualVbsPath };
}

function readShortcutBackup(dataDir) {
  const backupPath = getShortcutBackupPath(dataDir);
  if (!fs.existsSync(backupPath)) return { version: 1, shortcuts: {} };
  try {
    const parsed = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
    if (parsed && typeof parsed === 'object' && parsed.shortcuts && typeof parsed.shortcuts === 'object') {
      return { version: 1, shortcuts: parsed.shortcuts };
    }
  } catch {
    // Ignore
  }
  return { version: 1, shortcuts: {} };
}

function writeShortcutBackup(dataDir, backup) {
  atomicWriteFile(getShortcutBackupPath(dataDir), `${JSON.stringify(backup, null, 2)}\n`);
}

function getAllTargetExeNames(env = process.env) {
  const set = new Set();
  for (const def of buildPlatformDefinitions(env)) {
    if (def.blocksRemoteDebugFlag) continue;
    for (const pn of def.processNames || []) {
      if (pn.toLowerCase().endsWith('.exe')) set.add(pn);
    }
  }
  return [...set];
}

async function runPowerShellJson(scriptBody, payload = {}, options = {}) {
  if (typeof options.psRunner === 'function') return options.psRunner(scriptBody, payload);
  const fullScript = [
    '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
    '$ProgressPreference = "SilentlyContinue"',
    '$ErrorActionPreference = "Stop"',
    '$inputObj = $null',
    'if ($env:PRISMDECK_PS_INPUT) { $inputObj = $env:PRISMDECK_PS_INPUT | ConvertFrom-Json }',
    scriptBody,
  ].join('\n');
  const encoded = Buffer.from(fullScript, 'utf16le').toString('base64');
  const { stdout } = await execFileAsync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
    {
      windowsHide: true,
      timeout: options.timeoutMs ?? 12000,
      maxBuffer: 4 * 1024 * 1024,
      env: { ...process.env, PRISMDECK_PS_INPUT: JSON.stringify(payload) },
    }
  );
  const trimmed = String(stdout || '').trim();
  return trimmed ? JSON.parse(trimmed) : {};
}

const PS_INSPECT_SCRIPT = `
$shell = New-Object -ComObject WScript.Shell
$targetSet = New-Object 'System.Collections.Generic.HashSet[string]' ([System.StringComparer]::OrdinalIgnoreCase)
foreach ($t in @($inputObj.targetExes)) { if ($t) { [void]$targetSet.Add([string]$t) } }

$dirSpecs = New-Object System.Collections.ArrayList
if ($inputObj.customDirs -and @($inputObj.customDirs).Count -gt 0) {
  foreach ($d in @($inputObj.customDirs)) { if ($d) { [void]$dirSpecs.Add(@{ Path = [string]$d; Depth = 2 }) } }
} else {
  $candidates = @(
    @{ Path = ([Environment]::GetFolderPath('Desktop')); Depth = 0 },
    @{ Path = (Join-Path $env:USERPROFILE 'Desktop'); Depth = 0 },
    @{ Path = ([Environment]::GetFolderPath('Programs')); Depth = 2 },
    @{ Path = (Join-Path $env:APPDATA 'Microsoft\\Windows\\Start Menu\\Programs'); Depth = 2 }
  )
  foreach ($c in $candidates) { if ($c.Path) { [void]$dirSpecs.Add($c) } }
}

$seenFiles = New-Object 'System.Collections.Generic.HashSet[string]' ([System.StringComparer]::OrdinalIgnoreCase)
$shortcuts = New-Object System.Collections.ArrayList

foreach ($spec in $dirSpecs) {
  if (-not (Test-Path -LiteralPath $spec.Path)) { continue }
  $files = if ([int]$spec.Depth -le 0) {
    Get-ChildItem -LiteralPath $spec.Path -Filter '*.lnk' -File -ErrorAction SilentlyContinue
  } else {
    Get-ChildItem -LiteralPath $spec.Path -Filter '*.lnk' -File -Recurse -Depth ([int]$spec.Depth) -ErrorAction SilentlyContinue
  }
  foreach ($f in @($files)) {
    if (-not $seenFiles.Add($f.FullName)) { continue }
    try {
      $sc = $shell.CreateShortcut($f.FullName)
      $tp = [string]$sc.TargetPath
      if (-not $tp) { continue }
      $leaf = [System.IO.Path]::GetFileName($tp)
      $argsStr = [string]$sc.Arguments
      $isDual = ($leaf -ieq 'wscript.exe') -and ($argsStr -imatch 'launch-with-prismdeck\\.vbs')
      $effTarget = $tp
      if ($isDual -and ($argsStr -imatch '--exe\\s+"([^"]+)"')) { $effTarget = $Matches[1] }
      $effLeaf = [System.IO.Path]::GetFileName($effTarget)
      if ((-not $targetSet.Contains($effLeaf)) -and (-not $isDual)) { continue }
      [void]$shortcuts.Add([PSCustomObject]@{
        name = $f.Name
        path = $f.FullName
        targetPath = $tp
        effectiveTargetPath = $effTarget
        wrapped = $isDual
        arguments = $argsStr
        workingDirectory = [string]$sc.WorkingDirectory
        iconLocation = [string]$sc.IconLocation
        readOnly = (($f.Attributes -band [System.IO.FileAttributes]::ReadOnly) -ne 0)
      })
    } catch {}
  }
}

$regValue = $null
if ($inputObj.registryPath -and $inputObj.registryValueName) {
  try {
    $item = Get-ItemProperty -Path $inputObj.registryPath -Name $inputObj.registryValueName -ErrorAction SilentlyContinue
    if ($item) { $regValue = [string]$item.($inputObj.registryValueName) }
  } catch {}
}

[PSCustomObject]@{
  registryValue = $regValue
  startupShortcutExists = [bool]($inputObj.startupShortcutPath -and (Test-Path -LiteralPath $inputObj.startupShortcutPath))
  shortcuts = @($shortcuts)
} | ConvertTo-Json -Depth 5 -Compress
`;

const PS_APPLY_SCRIPT = `
$shell = New-Object -ComObject WScript.Shell
$errors = New-Object System.Collections.ArrayList
$updated = New-Object System.Collections.ArrayList

if ($inputObj.regAction -eq 'set' -and $inputObj.registryPath -and $inputObj.registryValueName) {
  if (-not (Test-Path -Path $inputObj.registryPath)) { New-Item -Path $inputObj.registryPath -Force | Out-Null }
  Set-ItemProperty -Path $inputObj.registryPath -Name $inputObj.registryValueName -Value ([string]$inputObj.registryValue) -Type String
} elseif ($inputObj.regAction -eq 'delete' -and $inputObj.registryPath -and $inputObj.registryValueName) {
  try {
    $existing = Get-ItemProperty -Path $inputObj.registryPath -Name $inputObj.registryValueName -ErrorAction SilentlyContinue
    if ($existing) { Remove-ItemProperty -Path $inputObj.registryPath -Name $inputObj.registryValueName -ErrorAction Stop }
  } catch { [void]$errors.Add($_.Exception.Message) }
}

foreach ($op in @($inputObj.shortcutOps)) {
  if (-not $op -or -not $op.path -or -not (Test-Path -LiteralPath $op.path)) { continue }
  try {
    $fi = Get-Item -LiteralPath $op.path -ErrorAction Stop
    if (($fi.Attributes -band [System.IO.FileAttributes]::ReadOnly) -ne 0) { continue }
    $sc = $shell.CreateShortcut($op.path)
    if ($op.targetPath) { $sc.TargetPath = [string]$op.targetPath }
    if ($null -ne $op.arguments) { $sc.Arguments = [string]$op.arguments }
    if ($null -ne $op.workingDirectory) { $sc.WorkingDirectory = [string]$op.workingDirectory }
    if ($op.iconLocation) { $sc.IconLocation = [string]$op.iconLocation }
    $sc.Save()
    [void]$updated.Add($op.path)
  } catch { [void]$errors.Add($_.Exception.Message) }
}

[PSCustomObject]@{ updated = @($updated); errors = @($errors) } | ConvertTo-Json -Depth 4 -Compress
`;

function resolveAutostartConfig(options = {}) {
  const platform = options.platform ?? process.platform;
  const repoRoot = path.resolve(options.repoRoot || DEFAULT_REPO_ROOT);
  const dataDir = resolveDataDir(options);
  return {
    platform,
    repoRoot,
    dataDir,
    registryPath: options.registryPath || DEFAULT_REGISTRY_PATH,
    registryValueName: options.registryValueName || DEFAULT_REGISTRY_VALUE_NAME,
    startupShortcutPath: path.join(
      process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'),
      'Microsoft',
      'Windows',
      'Start Menu',
      'Programs',
      'Startup',
      DEFAULT_STARTUP_SHORTCUT_NAME
    ),
    vbsPath: path.join(repoRoot, 'start-prismdeck-silent.vbs'),
    customDirs: Array.isArray(options.shortcutDirs) ? options.shortcutDirs.map((d) => path.resolve(d)) : null,
    targetExes: options.targetExes || getAllTargetExeNames(),
    psRunner: options.psRunner || null,
    timeoutMs: options.timeoutMs ?? 12000,
    assumeDaemonActive: options.assumeDaemonActive === true,
  };
}

export async function getAutostartStatus(options = {}) {
  const cfg = resolveAutostartConfig(options);
  if (cfg.platform !== 'win32') {
    return {
      ok: true,
      supported: false,
      enabled: false,
      startupRegistered: false,
      shortcutCount: 0,
      patchedShortcuts: 0,
      shortcuts: [],
      daemonLockActive: cfg.assumeDaemonActive || isDaemonLockActive(cfg.dataDir),
    };
  }
  const backup = readShortcutBackup(cfg.dataDir);
  const inspectData = await runPowerShellJson(
    PS_INSPECT_SCRIPT,
    {
      targetExes: cfg.targetExes,
      customDirs: cfg.customDirs || [],
      registryPath: cfg.registryPath,
      registryValueName: cfg.registryValueName,
      startupShortcutPath: cfg.startupShortcutPath,
    },
    { psRunner: cfg.psRunner, timeoutMs: cfg.timeoutMs }
  );
  const rawShortcuts = Array.isArray(inspectData.shortcuts) ? inspectData.shortcuts : [];
  const shortcuts = rawShortcuts.map((item) => ({
    name: String(item.name || path.basename(item.path)),
    path: String(item.path || ''),
    targetExe: path.basename(String(item.effectiveTargetPath || item.targetPath || '')),
    hasCdpFlag: hasRemoteDebuggingFlag(item.arguments) || String(item.arguments || '').includes('--webview2-port'),
    hasDualLauncher: Boolean(item.wrapped),
    backedUp: Boolean(backup.shortcuts[normalizePathKey(item.path)]),
  }));
  const regVal = String(inspectData.registryValue || '').toLowerCase();
  const startupRegistered =
    (regVal.includes('start-prismdeck-silent.vbs') || regVal.includes(cfg.vbsPath.toLowerCase())) &&
    fs.existsSync(cfg.vbsPath);

  return {
    ok: true,
    supported: true,
    enabled: startupRegistered,
    startupRegistered,
    shortcutCount: shortcuts.length,
    patchedShortcuts: shortcuts.filter((s) => s.hasCdpFlag).length,
    shortcuts,
    daemonLockActive: cfg.assumeDaemonActive || isDaemonLockActive(cfg.dataDir),
  };
}

export async function enableAutostart(options = {}) {
  const cfg = resolveAutostartConfig(options);
  if (cfg.platform !== 'win32') return getAutostartStatus(options);

  const { vbsPath, dualVbsPath } = ensureSilentLauncherFiles({ repoRoot: cfg.repoRoot });
  const inspectData = await runPowerShellJson(
    PS_INSPECT_SCRIPT,
    {
      targetExes: cfg.targetExes,
      customDirs: cfg.customDirs || [],
      registryPath: cfg.registryPath,
      registryValueName: cfg.registryValueName,
      startupShortcutPath: cfg.startupShortcutPath,
    },
    { psRunner: cfg.psRunner, timeoutMs: cfg.timeoutMs }
  );

  const rawShortcuts = Array.isArray(inspectData.shortcuts) ? inspectData.shortcuts : [];
  const backup = readShortcutBackup(cfg.dataDir);
  let backupDirty = false;
  const shortcutOps = [];
  const wscriptPath = getWscriptPath();

  if (options.patchShortcuts !== false) {
    for (const sc of rawShortcuts) {
      const lnkPath = String(sc.path || '');
      if (!lnkPath || sc.readOnly) continue;
      const key = normalizePathKey(lnkPath);
      if (!backup.shortcuts[key]) {
        backup.shortcuts[key] = {
          path: lnkPath,
          name: String(sc.name || path.basename(lnkPath)),
          targetPath: String(sc.effectiveTargetPath || sc.targetPath || ''),
          arguments: sc.wrapped ? '' : String(sc.arguments || ''),
          workingDirectory: String(sc.workingDirectory || ''),
          iconLocation: String(sc.iconLocation || ''),
          backedUpAt: new Date().toISOString(),
        };
        backupDirty = true;
      }
      const orig = backup.shortcuts[key];
      const origExe = String(orig.targetPath || sc.effectiveTargetPath || sc.targetPath || '');
      if (!origExe) continue;
      const isOllama = path.basename(origExe).toLowerCase() === 'ollama app.exe';
      const dualArgs = isOllama
        ? `//B //NoLogo "${dualVbsPath}" --exe "${origExe}" --webview2-port 9229`
        : `//B //NoLogo "${dualVbsPath}" --exe "${origExe}" ${ensureCdpArgument(orig.arguments).arguments}`;
      shortcutOps.push({
        path: lnkPath,
        targetPath: wscriptPath,
        arguments: dualArgs,
        workingDirectory: orig.workingDirectory || path.dirname(origExe),
        iconLocation: orig.iconLocation && orig.iconLocation !== ',0' ? orig.iconLocation : `${origExe},0`,
      });
    }
    if (backupDirty) writeShortcutBackup(cfg.dataDir, backup);
  }

  await runPowerShellJson(
    PS_APPLY_SCRIPT,
    {
      regAction: 'set',
      registryPath: cfg.registryPath,
      registryValueName: cfg.registryValueName,
      registryValue: buildStartupCommand(vbsPath),
      shortcutOps,
    },
    { psRunner: cfg.psRunner, timeoutMs: cfg.timeoutMs }
  );

  return getAutostartStatus(options);
}

export async function disableAutostart(options = {}) {
  const cfg = resolveAutostartConfig(options);
  if (cfg.platform !== 'win32') return getAutostartStatus(options);

  const backup = readShortcutBackup(cfg.dataDir);
  const shortcutOps = [];
  for (const [key, entry] of Object.entries(backup.shortcuts || {})) {
    if (!entry?.path || !fs.existsSync(entry.path)) {
      delete backup.shortcuts[key];
      continue;
    }
    shortcutOps.push({
      path: entry.path,
      targetPath: entry.targetPath || '',
      arguments: entry.arguments || '',
      workingDirectory: entry.workingDirectory || '',
      iconLocation: entry.iconLocation || (entry.targetPath ? `${entry.targetPath},0` : ',0'),
    });
    delete backup.shortcuts[key];
  }

  await runPowerShellJson(
    PS_APPLY_SCRIPT,
    {
      regAction: 'delete',
      registryPath: cfg.registryPath,
      registryValueName: cfg.registryValueName,
      shortcutOps,
    },
    { psRunner: cfg.psRunner, timeoutMs: cfg.timeoutMs }
  );

  const backupPath = getShortcutBackupPath(cfg.dataDir);
  if (fs.existsSync(backupPath)) {
    fs.rmSync(backupPath, { force: true });
  }
  return getAutostartStatus(options);
}

export async function ensureDaemonRunning(options = {}) {
  const repoRoot = path.resolve(options.repoRoot || DEFAULT_REPO_ROOT);
  const dataDir = resolveDataDir(options);
  const port = Number(options.port || 19430);

  const existing = await checkExistingInstance({
    dataDir,
    port,
    fetchImpl: options.fetchImpl,
    timeoutMs: options.timeoutMs ?? 250,
  });

  if (existing.running) {
    const studioUrl = existing.studioUrl || `http://127.0.0.1:${existing.port || port}`;
    if (options.triggerBurst !== false) {
      await triggerDaemonBurst(studioUrl, { durationMs: 5000, reason: 'ensure-running-wake' });
    }
    return {
      ok: true,
      started: false,
      alreadyRunning: true,
      port: existing.port || port,
      studioUrl,
    };
  }

  const daemonEntry = path.join(repoRoot, 'sidecars', 'daemon', 'main.mjs');
  const args = [daemonEntry, '--port', String(port)];
  if (options.dataDir) args.push('--data-dir', path.resolve(options.dataDir));
  const child = (options.spawnImpl || spawn)(process.execPath, args, {
    cwd: repoRoot,
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  });
  child?.unref?.();

  return {
    ok: true,
    started: true,
    alreadyRunning: false,
    port,
    studioUrl: `http://127.0.0.1:${port}`,
  };
}
