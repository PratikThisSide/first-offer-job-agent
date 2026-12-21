$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
New-Item -ItemType Directory -Force vault | Out-Null
foreach ($key in 'db','backup','login') {
 if (!(Test-Path "vault/$key")) {
  node -e "require('fs').writeFileSync('vault/$key',require('crypto').randomBytes(24).toString('hex'),{flag:'wx'})"
 }
}
docker compose up -d --build
