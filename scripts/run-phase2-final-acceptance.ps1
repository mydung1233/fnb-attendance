$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot
$adminPasswordSecure = Read-Host 'Existing ADMIN password' -AsSecureString
$expoPasswordSecure = Read-Host 'Temporary password for four fixture accounts' -AsSecureString
$adminPasswordPtr = [IntPtr]::Zero
$expoPasswordPtr = [IntPtr]::Zero
$serviceKeyFromClipboard = $null
$exitCode = 1
try {
  $null = Read-Host 'Copy Supabase service role Secret Key to Clipboard, then press Enter'
  $serviceKeyFromClipboard = (Get-Clipboard -Raw).Trim()
  $adminPasswordPtr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($adminPasswordSecure)
  $expoPasswordPtr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($expoPasswordSecure)
  $env:PHASE2_ADMIN_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($adminPasswordPtr)
  $env:SUPABASE_SERVICE_ROLE_KEY = $serviceKeyFromClipboard
  $env:PHASE2_EXPO_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($expoPasswordPtr)
  Push-Location $repoRoot
  node --env-file=.env.local scripts/phase2-final-preflight.mjs
  if ($LASTEXITCODE -ne 0) { throw "Final preflight failed with exit code $LASTEXITCODE." }
  node --env-file=.env.local scripts/recover-phase2-live-test.mjs
  if ($LASTEXITCODE -ne 0) { throw "Enhanced recovery failed with exit code $LASTEXITCODE." }
  node --env-file=.env.local scripts/prepare-phase2-expo-password.mjs
  if ($LASTEXITCODE -ne 0) { throw "Fixture password preparation failed with exit code $LASTEXITCODE." }
  node --env-file=.env.local scripts/run-phase2-business-acceptance.mjs
  $exitCode = $LASTEXITCODE
}
finally {
  Pop-Location -ErrorAction SilentlyContinue
  if ($adminPasswordPtr -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($adminPasswordPtr) }
  if ($expoPasswordPtr -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($expoPasswordPtr) }
  $serviceKeyFromClipboard = $null
  Set-Clipboard -Value 'CLEARED' -ErrorAction SilentlyContinue
  Remove-Variable adminPasswordSecure, expoPasswordSecure, adminPasswordPtr, expoPasswordPtr -ErrorAction SilentlyContinue
  Remove-Item Env:PHASE2_ADMIN_PASSWORD, Env:SUPABASE_SERVICE_ROLE_KEY, Env:PHASE2_EXPO_PASSWORD -ErrorAction SilentlyContinue
}
if ($exitCode -ne 0) { exit $exitCode }
