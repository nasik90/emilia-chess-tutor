$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
if (-not (Test-Path .env)) {
  $bytes = New-Object byte[] 32
  $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
  try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
  $password = [BitConverter]::ToString($bytes).Replace('-', '')
  Set-Content -Path .env -Encoding Ascii -Value "POSTGRES_PASSWORD=$password"
}
docker compose up --build --wait
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
$port = docker compose port app 8080
Start-Process "http://$port"
