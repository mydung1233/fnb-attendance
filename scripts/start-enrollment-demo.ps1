param(
  [switch]$ConsentedTestData,
  [switch]$ClearSavedPassword,
  [string]$CaFile,
  [string]$Cloudflared,
  [Alias('Tunnel')][ValidateSet('ngrok','cloudflare')][string]$TunnelProvider = 'ngrok',
  [ValidateRange(1, 86400)][int]$DnsTimeoutSeconds = 180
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
if ($TunnelProvider -eq 'ngrok') {
  $agent = Get-Command ngrok.exe -CommandType Application -ErrorAction SilentlyContinue
  if (!$agent) { throw 'Install ngrok and add it to PATH before starting the demo.' }
  if (Get-Process -Name ngrok -ErrorAction SilentlyContinue) {
    throw 'An ngrok agent is already running. Stop it before starting this demo.'
  }
  & $agent.Source config check *> $null
  if ($LASTEXITCODE -ne 0) { throw 'Check the ngrok configuration for this Windows user.' }
  Push-Location -LiteralPath (Join-Path $repo 'ai-service')
  try {
    & $python -m app.setup_enrollment --ca-file $ca --ngrok-demo $agent.Source
    exit $LASTEXITCODE
  } finally {
    Pop-Location
  }
}
if (-not (Test-Path -LiteralPath $Cloudflared -PathType Leaf)) {
  $Cloudflared = (Get-Command cloudflared -CommandType Application -ErrorAction Stop).Source
}
$connector = (Resolve-Path -LiteralPath $Cloudflared).Path
$logBase = Join-Path $env:TEMP ("fnb-enrollment-tunnel-" + [guid]::NewGuid())
$stderrLog = "$logBase.stderr.log"
$stdoutLog = "$logBase.stdout.log"
$tunnelArgs = @(
  'tunnel', '--no-autoupdate', '--protocol', 'http2', '--edge-ip-version', '4',
  '--url', 'http://127.0.0.1:8001'
)

function Get-ReadyOrigin($process) {
  # Query only the loopback metrics listener owned by this connector.
  $listeners = Get-NetTCPConnection -State Listen -LocalAddress 127.0.0.1 -OwningProcess $process.Id -ErrorAction SilentlyContinue
  foreach ($listener in $listeners) {
    $base = "http://127.0.0.1:$($listener.LocalPort)"
    try {
      $ready = Invoke-RestMethod "$base/ready" -TimeoutSec 2 -MaximumRedirection 0
      if ($ready.readyConnections -lt 1) { continue }
      $info = Invoke-RestMethod "$base/quicktunnel" -TimeoutSec 2 -MaximumRedirection 0
      if (!$process.HasExited -and $info.hostname -cmatch '^[a-z0-9-]+\.trycloudflare\.com$') {
        return "https://$($info.hostname)"
      }
    } catch { continue }
  }
}

function Read-TunnelLog {
  return ((Get-Content -LiteralPath $stderrLog,$stdoutLog -Raw -ErrorAction SilentlyContinue) -join "`n")
}

function Get-RegisteredLogOrigin($process) {
  # Only this launch's two streams. Never trust the invitation URL alone.
  $log = Read-TunnelLog
  if ($log -notmatch '(?m)\bRegistered tunnel connection\b') { return }
  $urls = [regex]::Matches($log, '(?m)^\S+\s+INF\s+\|\s+(https://[a-z0-9-]+\.trycloudflare\.com)\s+\|\s*$')
  if ($urls.Count -eq 1 -and !$process.HasExited) { return $urls[0].Groups[1].Value }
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
  # A closed console can leave a working connector behind. Never stop a borrowed process.
  $expected = '"' + $connector + '" ' + ($tunnelArgs -join ' ')
  foreach ($item in (Get-CimInstance Win32_Process -Filter "Name='cloudflared.exe'" -ErrorAction SilentlyContinue)) {
    if ($item.ExecutablePath -ne $connector -or $item.CommandLine.Trim() -ne $expected) { continue }
    $existing = Get-Process -Id $item.ProcessId -ErrorAction SilentlyContinue
    if (!$existing) { continue }
    $origin = Get-ReadyOrigin $existing
    if (!$origin) { continue }
    Write-Host "Checking existing project tunnel (PID $($existing.Id)) over DNS and HTTPS."
    & $python -m app.setup_enrollment --ca-file $ca --origin $origin --quick-tunnel-demo --dns-timeout $DnsTimeoutSeconds --connector-pid $existing.Id
    if ($LASTEXITCODE -ne 75) { exit $LASTEXITCODE }
  }
  $backoffSeconds = @(0, 15, 30)
  for ($attempt = 0; $attempt -lt $backoffSeconds.Count; $attempt++) {
    $origin = $null
    if ($backoffSeconds[$attempt]) {
      Write-Host "Retrying Cloudflare in $($backoffSeconds[$attempt]) seconds..."
      Start-Sleep -Seconds $backoffSeconds[$attempt]
    }
    Write-Host "Starting Cloudflare Quick Tunnel (attempt $($attempt + 1)/$($backoffSeconds.Count))..."
    # Start-Process redirects asynchronously. Never reuse an earlier attempt's log.
    $stderrLog = "$logBase.$attempt.stderr.log"
    $stdoutLog = "$logBase.$attempt.stdout.log"
    $tunnel = Start-Process -FilePath $connector -ArgumentList $tunnelArgs -RedirectStandardError $stderrLog -RedirectStandardOutput $stdoutLog -WindowStyle Hidden -PassThru
    $deadline = [Diagnostics.Stopwatch]::StartNew()
    do {
      if ($tunnel.HasExited) { break }
      $origin = Get-ReadyOrigin $tunnel
      if ($origin) { break }
      if ($deadline.Elapsed.TotalSeconds -ge 5) {
        $origin = Get-RegisteredLogOrigin $tunnel
        if ($origin) { Write-Warning 'Local metrics unavailable; registration and hostname confirmed from connector log.'; break }
      }
      Start-Sleep -Milliseconds 500
    } while ($deadline.Elapsed.TotalSeconds -lt 35)
    if (!$origin) { $origin = Get-RegisteredLogOrigin $tunnel }
    if ($origin) {
      Write-Host "Temporary tunnel registered (+$([math]::Round($deadline.Elapsed.TotalSeconds,1))s). Verifying public HTTPS before starting Expo."
      & $python -m app.setup_enrollment --ca-file $ca --origin $origin --quick-tunnel-demo --dns-timeout $DnsTimeoutSeconds --connector-pid $tunnel.Id
      $demoExit = $LASTEXITCODE
      if ($demoExit -eq 76) {
        Write-Host "Connector alive=$(!$tunnel.HasExited); local metrics ready=$([bool](Get-ReadyOrigin $tunnel))."
        exit $demoExit
      }
      if ($demoExit -ne 75) { exit $demoExit }
      $failure = 'The registered hostname did not pass the public HTTPS check. See the probe error above.'
      Write-Warning $failure
      Stop-DemoTunnel $tunnel
      Remove-Item -LiteralPath $stderrLog,$stdoutLog -ErrorAction SilentlyContinue
      $tunnel = $null
      continue
    }

    $exited = $tunnel.HasExited
    Stop-DemoTunnel $tunnel
    $output = Read-TunnelLog
    $provisioning = [regex]::Match($output, '(?im)^.*quick tunnel provisioning failed[^\r\n]*')
    $failure = if ($provisioning.Success) { $provisioning.Value.Trim() }
      elseif ($exited) { "cloudflared exited with code $($tunnel.ExitCode) before registration." }
      else { 'Could not confirm a ready connector and Quick Tunnel hostname via local metrics.' }
    Write-Warning $failure
    Write-Host "Log registration=$($output -match 'Registered tunnel connection'); hostname=$($output -match 'https://[a-z0-9-]+\.trycloudflare\.com')."
    Remove-Item -LiteralPath $stderrLog,$stdoutLog -ErrorAction SilentlyContinue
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
