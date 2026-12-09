param(
  [switch]$ConsentedTestData,
  [switch]$ClearSavedPassword,
  [string]$CaFile,
  [string]$Cloudflared
)

$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$python = Join-Path $repo 'ai-service\.venv\Scripts\python.exe'
if (-not (Test-Path -LiteralPath $python -PathType Leaf)) {
  throw 'Run .\scripts\setup.ps1 to create the Python 3.11 environment.'
}
if ($ClearSavedPassword) {
  Push-Location -LiteralPath (Join-Path $repo 'ai-service')
  try {
    & $python -m app.enrollment_credentials
    exit $LASTEXITCODE
  } finally {
    Pop-Location
  }
}
if (-not $ConsentedTestData) {
  throw 'Use -ConsentedTestData only for a supervised demonstration with owner-approved test captures.'
}
if (-not $CaFile) {
  $CaFile = Join-Path $repo 'ai-service\secrets\supabase-ca.crt'
  if (-not (Test-Path -LiteralPath $CaFile -PathType Leaf)) {
    $CaFile = Join-Path $repo 'ai-service\config\supabase-ca.crt'
  }
}
if (-not $Cloudflared) { $Cloudflared = Join-Path $repo 'ai-service\.cache\tools\cloudflared.exe' }
if (-not (Test-Path -LiteralPath $CaFile -PathType Leaf)) {
  throw 'Run .\scripts\setup.ps1 first to configure the Supabase CA certificate.'
}
$occupied = @(Get-NetTCPConnection -State Listen -LocalPort 8001,8081 -ErrorAction SilentlyContinue)
if ($occupied) {
  $ownerInfo = ($occupied | ForEach-Object { "port $($_.LocalPort) (PID $($_.OwningProcess))" }) -join ', '
  throw "Close the previous demo or release $ownerInfo before reopening the tunnel."
}
$ca = (Resolve-Path -LiteralPath $CaFile).Path
if (-not (Test-Path -LiteralPath $Cloudflared -PathType Leaf)) {
  $Cloudflared = (Get-Command cloudflared -CommandType Application -ErrorAction Stop).Source
}
$connector = (Resolve-Path -LiteralPath $Cloudflared).Path
$logBase = Join-Path $env:TEMP ("fnb-enrollment-tunnel-" + [guid]::NewGuid())
$stderrLog = "$logBase.stderr.log"
$stdoutLog = "$logBase.stdout.log"

function Read-TunnelLog {
  return ((Get-Content -LiteralPath $stderrLog,$stdoutLog -Raw -ErrorAction SilentlyContinue) -join "`n")
}

function Stop-DemoTunnel($process) {
  if ($process -and -not $process.HasExited) {
    Stop-Process -InputObject $process -ErrorAction SilentlyContinue
    if (-not $process.WaitForExit(5000)) {
      throw "The project Cloudflare process (PID $($process.Id)) did not exit within 5 seconds."
    }
  }
}

$tunnel = $null
Push-Location -LiteralPath (Join-Path $repo 'ai-service')
try {
  & $python -m app.setup_enrollment --ca-file $ca --probe
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
  $failure = ''
  $backoffSeconds = @(0, 15, 30)
  for ($attempt = 0; $attempt -lt $backoffSeconds.Count; $attempt++) {
    $origin = $null
    if ($backoffSeconds[$attempt]) {
      Write-Host "Retrying Cloudflare in $($backoffSeconds[$attempt]) seconds..."
      Start-Sleep -Seconds $backoffSeconds[$attempt]
    }
    Write-Host "Starting Cloudflare Quick Tunnel (attempt $($attempt + 1)/$($backoffSeconds.Count))..."
    $tunnel = Start-Process -FilePath $connector -ArgumentList @(
      'tunnel', '--no-autoupdate', '--protocol', 'http2', '--edge-ip-version', '4',
      '--url', 'http://127.0.0.1:8001'
    ) -RedirectStandardError $stderrLog -RedirectStandardOutput $stdoutLog -WindowStyle Hidden -PassThru
    $deadline = [Diagnostics.Stopwatch]::StartNew()
    do {
      $output = Read-TunnelLog
      $match = [regex]::Match($output, 'https://[a-z0-9-]+\.trycloudflare\.com(?=\s|\||$)')
      if (-not $tunnel.HasExited -and $match.Success -and $output.Contains('Registered tunnel connection')) {
        $origin = $match.Value
        break
      }
      if ($tunnel.HasExited) { break }
      Start-Sleep -Milliseconds 500
    } while ($deadline.Elapsed.TotalSeconds -lt 35)
    if ($origin) {
      Write-Host 'Temporary tunnel registered. Verifying public HTTPS before starting Expo.'
      & $python -m app.setup_enrollment --ca-file $ca --origin $origin --quick-tunnel-demo
      $demoExit = $LASTEXITCODE
      if ($demoExit -ne 75) { exit $demoExit }
      $failure = 'The registered hostname did not pass the public HTTPS check. See the probe error above.'
      Write-Warning $failure
      Stop-DemoTunnel $tunnel
      $tunnel = $null
      continue
    }

    $exited = $tunnel.HasExited
    Stop-DemoTunnel $tunnel
    $output = Read-TunnelLog
    $provisioning = [regex]::Match($output, '(?im)^.*quick tunnel provisioning failed[^\r\n]*')
    $failure = if ($provisioning.Success) { $provisioning.Value.Trim() }
      elseif ($exited) { "cloudflared exited with code $($tunnel.ExitCode) before registration." }
      else { 'cloudflared did not register a connection within 35 seconds.' }
    Write-Warning $failure
    $output -split '\r?\n' | Where-Object { $_ } | Select-Object -Last 12 |
      ForEach-Object { Write-Host ($_ -replace 'https://[a-z0-9-]+\.trycloudflare\.com', '[temporary tunnel URL]') }
    $tunnel = $null
    # A permanent provisioning rejection will not improve with a retry.
    if ($provisioning.Success -and $failure -notmatch 'status (429|5\d{2})\b') { break }
  }
  throw "Cloudflare Quick Tunnel startup failed: $failure"
} finally {
  try {
    Stop-DemoTunnel $tunnel
  } finally {
    Remove-Item -LiteralPath $stderrLog,$stdoutLog -ErrorAction SilentlyContinue
    Pop-Location
  }
}
