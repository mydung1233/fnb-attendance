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
if (-not $CaFile) { $CaFile = Join-Path $repo 'ai-service\secrets\supabase-ca.crt' }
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
$log = Join-Path $env:TEMP ("fnb-enrollment-tunnel-" + [guid]::NewGuid() + '.log')
$tunnel = $null
Push-Location -LiteralPath (Join-Path $repo 'ai-service')
try {
  & $python -m app.setup_enrollment --ca-file $ca --probe
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
  $tunnel = Start-Process -FilePath $connector -ArgumentList @(
    'tunnel', '--no-autoupdate', '--protocol', 'http2', '--edge-ip-version', '4',
    '--url', 'http://127.0.0.1:8001'
  ) -RedirectStandardError $log -WindowStyle Hidden -PassThru
  $origin = $null
  $deadline = [DateTime]::UtcNow.AddSeconds(35)
  while ([DateTime]::UtcNow -lt $deadline -and -not $tunnel.HasExited) {
    $output = Get-Content -LiteralPath $log -Raw -ErrorAction SilentlyContinue
    if ($output) {
      $match = [regex]::Match($output, 'https://[a-z0-9-]+\.trycloudflare\.com(?=\s|$)')
      if ($match.Success -and $output.Contains('Registered tunnel connection')) {
        $origin = $match.Value
        break
      }
    }
    Start-Sleep -Milliseconds 500
  }
  if (-not $origin) { throw 'Cloudflare did not register the temporary enrollment tunnel.' }
  Write-Host 'Temporary tunnel ready. The enrollment password is requested if needed.'
  & $python -m app.setup_enrollment --ca-file $ca --origin $origin --quick-tunnel-demo
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
} finally {
  if ($tunnel -and -not $tunnel.HasExited) {
    Stop-Process -InputObject $tunnel -ErrorAction SilentlyContinue
    $null = $tunnel.WaitForExit(5000)
  }
  if (Test-Path -LiteralPath $log) { Remove-Item -LiteralPath $log -ErrorAction SilentlyContinue }
  Pop-Location
}
