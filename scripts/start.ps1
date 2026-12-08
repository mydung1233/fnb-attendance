param(
  [switch]$ConsentedTestData,
  [switch]$ClearSavedPassword
)

$ErrorActionPreference = 'Stop'
if ($ClearSavedPassword) {
  & (Join-Path $PSScriptRoot 'start-enrollment-demo.ps1') -ClearSavedPassword
  exit $LASTEXITCODE
}

$repo = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$python = Join-Path $repo 'ai-service\.venv\Scripts\python.exe'
if (-not (Test-Path -LiteralPath $python -PathType Leaf)) {
  throw 'Run .\scripts\setup.ps1 to create the Python 3.11 environment.'
}
$pythonVersion = & $python --version 2>$null
if ($LASTEXITCODE -ne 0 -or [string]$pythonVersion -notmatch '^Python 3\.11\.\d+') {
  throw 'The Python 3.11 environment cannot start. Install Python 3.11 (64-bit) if missing and run .\scripts\setup.ps1.'
}
$ca = Join-Path $repo 'ai-service\secrets\supabase-ca.crt'
$connector = Join-Path $repo 'ai-service\.cache\tools\cloudflared.exe'
if (-not (Test-Path -LiteralPath $ca -PathType Leaf)) {
  throw 'Run .\scripts\setup.ps1 first to configure the Supabase CA certificate.'
}
& (Join-Path $PSScriptRoot 'start-enrollment-demo.ps1') -ConsentedTestData:$ConsentedTestData -CaFile $ca -Cloudflared $connector
exit $LASTEXITCODE
