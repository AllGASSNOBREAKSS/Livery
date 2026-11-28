$ErrorActionPreference = 'Stop'
$RepoRoot = $PSScriptRoot
if (-not (Test-Path (Join-Path $RepoRoot 'package.json'))) {
  $InstallDir = Join-Path $env:LOCALAPPDATA 'PrismDeck'
  if (-not (Test-Path $InstallDir)) {
    git clone --depth 1 https://github.com/AllGASSNOBREAKSS/prismdeck.git $InstallDir
  } else {
    Push-Location $InstallDir; git pull --ff-only; Pop-Location
  }
  $RepoRoot = $InstallDir
}

Push-Location $RepoRoot
try {
  node cli/install-plugin.mjs
  node cli/desktop-app.mjs
} finally {
  Pop-Location
}
