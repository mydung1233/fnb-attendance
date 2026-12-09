$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$ai = Join-Path $repo 'ai-service'
$venvPython = Join-Path $ai '.venv\Scripts\python.exe'
$ca = Join-Path $ai 'secrets\supabase-ca.crt'
if (-not (Test-Path -LiteralPath $ca -PathType Leaf)) { $ca = Join-Path $ai 'config\supabase-ca.crt' }
$connector = Join-Path $ai '.cache\tools\cloudflared.exe'

function Test-Python311([string]$Executable, [string[]]$Selector = @()) {
  if (-not $Executable -or -not (Test-Path -LiteralPath $Executable -PathType Leaf)) { return $false }
  # A broken venv or a launcher without 3.11 can report its error on stderr.
  $ErrorActionPreference = 'Continue'
  $version = & $Executable @Selector --version 2>$null
  return ($LASTEXITCODE -eq 0 -and [string]$version -match '^Python 3\.11\.\d+')
}

function New-EnrollmentVenv {
  $target = Split-Path -Parent (Split-Path -Parent $venvPython)
  $launcher = Get-Command py -CommandType Application -ErrorAction SilentlyContinue
  if ($launcher -and (Test-Python311 $launcher.Source @('-3.11'))) {
    Backup-BrokenEnrollmentVenv $target
    & $launcher.Source -3.11 -m venv $target
    Assert-ExitCode 'Python virtual environment creation'
    return
  }
  $command = Get-Command python -CommandType Application -ErrorAction SilentlyContinue
  $candidates = @($command.Source, (Join-Path $env:LOCALAPPDATA 'Programs\Python\Python311\python.exe'),
    (Join-Path $env:ProgramFiles 'Python311\python.exe'))
  foreach ($candidate in $candidates) {
    if (Test-Python311 $candidate) {
      Backup-BrokenEnrollmentVenv $target
      & $candidate -m venv $target
      Assert-ExitCode 'Python virtual environment creation'
      return
    }
  }
  throw 'Python 3.11 (64-bit) was not found. Install it for your Windows user with the Python Launcher, reopen PowerShell, and run .\scripts\setup.ps1 again.'
}

function Backup-BrokenEnrollmentVenv([string]$Target) {
  if (Test-Path -LiteralPath $Target) {
    $backup = '.venv.broken-' + [guid]::NewGuid().ToString('N')
    Rename-Item -LiteralPath $Target -NewName $backup
    Write-Host "Preserved the broken environment as ai-service\$backup."
  }
}

function Assert-ExitCode([string]$Step) {
  if ($LASTEXITCODE -ne 0) { throw "$Step failed (exit $LASTEXITCODE)." }
}

if (-not (Get-Command node -CommandType Application -ErrorAction SilentlyContinue) -or
    -not (Get-Command npm.cmd -CommandType Application -ErrorAction SilentlyContinue)) {
  throw 'Node.js with npm is required. Install Node.js 22 LTS, reopen PowerShell, and run setup again.'
}
$nodeVersion = & node --version
if ($LASTEXITCODE -ne 0 -or [string]$nodeVersion -notmatch '^v(?<major>\d+)\.\d+\.\d+(?:[-+].*)?$' -or
    [int]$Matches['major'] -lt 22) {
  throw 'Install Node.js 22 LTS or later.'
}

Push-Location -LiteralPath $repo
try {
  if (-not (Test-Path -LiteralPath $ca -PathType Leaf)) {
    throw 'Missing the shared Supabase CA. Restore ai-service/config/supabase-ca.crt or provide the project CA in ai-service/secrets.'
  }

  & npm.cmd ls --all --silent | Out-Null
  if ($LASTEXITCODE -eq 0) {
    Write-Host 'Reusing installed Node dependencies.'
  } else {
    & npm.cmd ci
    Assert-ExitCode 'Node dependency installation'
  }
  if (Test-Python311 $venvPython) {
    Write-Host 'Reusing the Python 3.11 virtual environment.'
  } else {
    New-EnrollmentVenv
  }

  Push-Location -LiteralPath $ai
  try {
    & $venvPython -m pip install --disable-pip-version-check -r requirements.txt
    Assert-ExitCode 'Python dependency installation'
    & $venvPython -m pip check
    Assert-ExitCode 'Python dependency verification'
    & $venvPython -m app.smoke --download-models
    Assert-ExitCode 'AI model preparation'
    & $venvPython -m app.setup_enrollment --ca-file $ca --check-credential
    Assert-ExitCode 'Enrollment login verification'
  } finally {
    Pop-Location
  }

  if (-not (Test-Path -LiteralPath $connector -PathType Leaf) -and
      -not (Get-Command cloudflared -CommandType Application -ErrorAction SilentlyContinue)) {
    if (-not [Environment]::Is64BitOperatingSystem) { throw 'Install a Windows cloudflared binary on PATH before starting.' }
    $null = New-Item -ItemType Directory -Path (Split-Path -Parent $connector) -Force
    $download = "$connector.download"
    try {
      Invoke-WebRequest -UseBasicParsing -Uri 'https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe' -OutFile $download
      Move-Item -LiteralPath $download -Destination $connector
    } finally {
      if (Test-Path -LiteralPath $download) { Remove-Item -LiteralPath $download }
    }
  }
  Write-Host 'Setup complete. Run .\scripts\start.ps1 -ConsentedTestData for the supervised demo.'
} finally {
  Pop-Location
}
