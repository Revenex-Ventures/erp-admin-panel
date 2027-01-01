param(
  [string]$RepoRoot = (Split-Path -Parent $PSScriptRoot),
  [string]$WslDistribution = 'Ubuntu',
  [int]$SupabasePort = 54321,
  [int]$ErpPort = 3000,
  [string]$AdbSerial = ''
)

$ErrorActionPreference = 'Stop'
$wsl = Get-Command wsl.exe -ErrorAction Stop
$adb = Get-Command adb.exe -ErrorAction SilentlyContinue

# Keep the existing owner-managed WSL sleep-infinity process alive. Starting
# another harmless keepalive is safe; this script never terminates WSL or Docker.
$keepalive = Get-CimInstance Win32_Process -Filter "Name='wsl.exe'" |
  Where-Object { $_.CommandLine -match [regex]::Escape($WslDistribution) -and $_.CommandLine -match 'sleep infinity' }
if (-not $keepalive) {
  Start-Process -FilePath $wsl.Source -ArgumentList @('-d', $WslDistribution, '--', 'sleep', 'infinity') -WindowStyle Hidden
}

$dockerReady = $false
for ($attempt = 0; $attempt -lt 30; $attempt++) {
  & $wsl.Source -d $WslDistribution -- docker info --format '{{.ServerVersion}}' *> $null
  if ($LASTEXITCODE -eq 0) { $dockerReady = $true; break }
  Start-Sleep -Seconds 2
}
if (-not $dockerReady) { throw 'Docker is not available in WSL; existing containers were not changed.' }

$healthy = $false
for ($attempt = 0; $attempt -lt 60; $attempt++) {
  $states = & $wsl.Source -d $WslDistribution -- sh -lc "docker ps --filter name=supabase_ --format '{{.Names}} {{.Status}}'"
  $required = @('supabase_db_', 'supabase_auth_', 'supabase_kong_')
  $healthy = $true
  foreach ($prefix in $required) {
    $line = $states | Where-Object { $_ -like "$prefix*" } | Select-Object -First 1
    if (-not $line -or ($prefix -ne 'supabase_db_' -and $line -notmatch 'healthy|Up')) { $healthy = $false }
  }
  if ($healthy) {
    try {
      $response = Invoke-WebRequest -Uri "http://127.0.0.1:$SupabasePort/auth/v1/health" -TimeoutSec 3
      if ($response.StatusCode -eq 200) { break }
    } catch { $healthy = $false }
  }
  Start-Sleep -Seconds 2
}
if (-not $healthy) { throw "Supabase did not pass Windows HTTP health on port $SupabasePort." }

$erpUp = $false
try { $erpUp = (Invoke-WebRequest -Uri "http://127.0.0.1:$ErpPort/login" -TimeoutSec 2).StatusCode -eq 200 } catch { }
if (-not $erpUp) {
  $existing = Get-CimInstance Win32_Process -Filter "Name='node.exe'" |
    Where-Object { $_.CommandLine -match 'vite.*--port 3000|start-erp\.mjs' }
  if (-not $existing) {
    Start-Process -FilePath 'node.exe' -ArgumentList @((Join-Path $RepoRoot '.local/start-erp.mjs')) -WorkingDirectory $RepoRoot -WindowStyle Hidden
  }
  for ($attempt = 0; $attempt -lt 30; $attempt++) {
    try { if ((Invoke-WebRequest -Uri "http://127.0.0.1:$ErpPort/login" -TimeoutSec 2).StatusCode -eq 200) { $erpUp = $true; break } } catch { }
    Start-Sleep -Seconds 2
  }
}
if (-not $erpUp) { throw "ERP did not become ready on port $ErpPort." }

if ($adb) {
  $devices = & $adb.Source devices -l | Select-String 'device$'
  foreach ($device in $devices) {
    $serial = ($device.ToString() -split '\s+')[0]
    if ($AdbSerial -and $serial -ne $AdbSerial) { continue }
    & $adb.Source -s $serial reverse tcp:54321 tcp:$SupabasePort
    if ($LASTEXITCODE -ne 0) { Write-Warning "ADB reverse failed for authorized device $serial." }
    else { Write-Output "ADB reverse configured for $serial." }
  }
}

Write-Output "Supabase HTTP healthy: http://127.0.0.1:$SupabasePort/auth/v1/health"
Write-Output "ERP available: http://127.0.0.1:$ErpPort/"
