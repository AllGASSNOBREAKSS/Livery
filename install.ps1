$ErrorActionPreference='Stop'
Push-Location $PSScriptRoot
try {
  npm run release:local
  if($LASTEXITCODE -ne 0){throw 'Build failed'}
  $installer=Get-ChildItem -LiteralPath (Join-Path $PSScriptRoot 'app\src-tauri\target\release\bundle\nsis') -Filter '*-setup.exe' | Sort-Object LastWriteTime -Descending | Select-Object -First 1
  Start-Process -FilePath $installer.FullName -Wait
} finally {Pop-Location}
