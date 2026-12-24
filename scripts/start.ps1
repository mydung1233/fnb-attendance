param(
  [switch]$CheckAIConfig,
  [switch]$ConsentedTestData,
  [switch]$ClearSavedPassword,
  [ValidateSet('ngrok','cloudflare')][string]$Tunnel = 'ngrok',
  [ValidateRange(1, 86400)][int]$DnsTimeoutSeconds = 180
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
& $python (Join-Path $repo 'ai-service\app\enrollment_config.py')
if ($LASTEXITCODE -ne 0 -or $CheckAIConfig) { exit $LASTEXITCODE }
& (Join-Path $PSScriptRoot 'start-enrollment-demo.ps1') -ConsentedTestData:$ConsentedTestData -Tunnel $Tunnel -DnsTimeoutSeconds $DnsTimeoutSeconds
exit $LASTEXITCODE
