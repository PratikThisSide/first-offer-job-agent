$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
$base='http://127.0.0.1:4317'
$headers=@{'X-Local'='1'}
$body=@{password=(Get-Content -Raw vault/login).Trim()} | ConvertTo-Json
Invoke-RestMethod -Uri "$base/login" -Headers $headers -Method Post -Body $body -ContentType 'application/json' -SessionVariable localSession | Out-Null
try {
 Invoke-RestMethod -Uri "$base/backup" -WebSession $localSession -Headers $headers -Method Post -Body '{}' -ContentType 'application/json'
} finally {
 Invoke-RestMethod -Uri "$base/logout" -WebSession $localSession -Headers $headers -Method Post -Body '{}' -ContentType 'application/json' | Out-Null
}
