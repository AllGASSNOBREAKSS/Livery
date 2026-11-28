param([switch]$PurgeData)
$ErrorActionPreference = 'Continue'
$RepoRoot = $PSScriptRoot
Push-Location $RepoRoot
try {
  node cli/studio.mjs --shutdown --clean 2>$null
  node cli/autostart.mjs uninstall 2>$null
  node cli/remove.mjs 2>$null
  if ($PurgeData) {
    $dataDir = Join-Path $RepoRoot '.prismdeck-data'
    if (Test-Path $dataDir) { Remove-Item -Recurse -Force $dataDir }
  }
} finally {
  Pop-Location
}
Write-Host "PrismDeck cleanly uninstalled and shortcuts restored."
