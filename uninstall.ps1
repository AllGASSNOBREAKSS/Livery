$ErrorActionPreference='Stop'
$uninstaller=Join-Path $env:LOCALAPPDATA 'Programs\Livery\uninstall.exe'
if(-not (Test-Path -LiteralPath $uninstaller)){$uninstaller=Join-Path $env:LOCALAPPDATA 'Livery\uninstall.exe'}
if(Test-Path -LiteralPath $uninstaller){Start-Process -FilePath $uninstaller -Wait}else{Write-Host 'Livery is not installed. Open Windows Settings > Apps to inspect other installs.'}
