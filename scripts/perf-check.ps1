param([int]$DurationSeconds=300,[int]$SampleSeconds=2,[Parameter(Mandatory=$true)][string]$ConnectionFile,[string]$OutputPath='perf-report.md')
$ErrorActionPreference='Stop'
$connection=Get-Content -LiteralPath $ConnectionFile -Raw | ConvertFrom-Json
$headers=@{Authorization="Bearer $($connection.token)"}
$base="http://127.0.0.1:$($connection.port)"
function Request($route,$method='GET',$body=$null) { $params=@{Uri="$base$route";Headers=$headers;Method=$method;TimeoutSec=10};if($null -ne $body){$params.Body=$body|ConvertTo-Json -Depth 10 -Compress;$params.ContentType='application/json'};Invoke-RestMethod @params }
$original=Request '/api/config'
$rows=[System.Collections.Generic.List[object]]::new()
$logical=[Environment]::ProcessorCount
try {
 foreach($phase in @('off','on')) {
  Request '/api/config' 'PATCH' @{enabled=($phase -eq 'on')} | Out-Null
  $until=(Get-Date).AddSeconds($DurationSeconds/2)
  while((Get-Date) -lt $until) {
   $perf=Request '/api/perf'
   try { $counters=(Get-Counter '\Process(*)\% Processor Time','\Process(*)\Working Set - Private','\Process(*)\ID Process' -ErrorAction Stop).CounterSamples;$source='Get-Counter' } catch { $counters=@();$source='CIM fallback' }
   $processes=Get-CimInstance Win32_PerfFormattedData_PerfProc_Process | Where-Object {$_.Name -match '^(livery|livery-engine|ChatGPT|Antigravity|DeepSeek Harness|ollama app|OpenCode|Hermes|Cursor|msedgewebview2|msedge)(#\d+)?$' -or $_.IDProcess -eq $perf.engine.pid}
   foreach($p in $processes) {
    $cpu=[double]$p.PercentProcessorTime/$logical
    $private=[double]$p.WorkingSetPrivate/1MB
    if($counters.Count){$match=$counters|Where-Object {$_.InstanceName -eq $p.Name -and $_.Path -like '*% processor time'};if($match){$cpu=[double]$match[0].CookedValue/$logical}}
    $rows.Add([pscustomobject]@{phase=$phase;time=(Get-Date).ToString('o');name=$p.Name;pid=$p.IDProcess;cpu=$cpu;privateMB=$private;source=$source})
   }
   Start-Sleep -Seconds $SampleSeconds
  }
 }
} finally {Request '/api/config' 'PATCH' @{enabled=$original.enabled} | Out-Null}
$report=[System.Collections.Generic.List[string]]::new()
$report.Add('# Livery performance check')
$report.Add('')
$report.Add("Measured for $DurationSeconds seconds in total, half with themes off and half on. CPU is normalized across $logical logical processors. Other activity in a host contributes to its CPU; this is an observed comparison, not attribution of every sample to Livery.")
$report.Add('')
$report.Add('| Phase | Process | Average CPU % | Average private MB |')
$report.Add('|---|---|---:|---:|')
foreach($group in ($rows|Group-Object phase,name)) { $avgCpu=($group.Group|Measure-Object cpu -Average).Average;$avgMem=($group.Group|Measure-Object privateMB -Average).Average;$first=$group.Group[0];$report.Add(('| {0} | {1} | {2:N2} | {3:N1} |' -f $first.phase,$first.name,$avgCpu,$avgMem)) }
$report.Add('')
$report.Add('GPU, theme latency, animation frames, sleep/resume and DPI require their own checks. This report does not mark those budgets as passed.')
$report|Set-Content -LiteralPath $OutputPath
$rows|ConvertTo-Json -Depth 4|Set-Content -LiteralPath ([IO.Path]::ChangeExtension($OutputPath,'.json'))
Write-Output "Saved performance report to $OutputPath"
