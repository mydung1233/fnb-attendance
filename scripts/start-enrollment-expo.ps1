param(
  [Parameter(Mandatory = $true)]
  [string]$Origin
)

$ErrorActionPreference = 'Stop'
$uri = $null
if (-not [Uri]::TryCreate($Origin, [UriKind]::Absolute, [ref]$uri) -or
    $uri.Scheme -ne 'https' -or $uri.UserInfo -or $uri.AbsolutePath -ne '/' -or
    $uri.Query -or $uri.Fragment) {
  throw 'Supply the HTTPS enrollment origin without a path, query or credentials.'
}

$previousOrigin = $env:EXPO_PUBLIC_ENROLLMENT_ORIGIN
Push-Location -LiteralPath (Join-Path $PSScriptRoot '..')
try {
  $env:EXPO_PUBLIC_ENROLLMENT_ORIGIN = $uri.GetLeftPart([UriPartial]::Authority)
  npx expo start --go --web
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
} finally {
  $env:EXPO_PUBLIC_ENROLLMENT_ORIGIN = $previousOrigin
  Pop-Location
}
