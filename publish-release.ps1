param(
  [Parameter(Mandatory = $true)]
  [string]$Version
)

$ErrorActionPreference = "Stop"
$cleanVer = $Version.TrimStart('v')
if ($cleanVer -notmatch '^\d+\.\d+\.\d+$') {
  throw "Bitte semantische Version angeben, z. B. 1.0.1"
}

Push-Location $PSScriptRoot
try {
  $pkgPath = Join-Path $PSScriptRoot "package.json"
  $pkg = Get-Content $pkgPath -Raw | ConvertFrom-Json
  $pkg.version = $cleanVer
  $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
  [System.IO.File]::WriteAllText($pkgPath, ($pkg | ConvertTo-Json -Depth 10) + "`n", $utf8NoBom)

  git add -A
  git commit -m "Release v$cleanVer"
  git tag "v$cleanVer"
  git push origin main --tags
  Write-Host "✅ Tag v$cleanVer gepusht! GitHub Actions baut jetzt automatisch den Windows-Installer & veröffentlicht das Release."
} finally {
  Pop-Location
}
