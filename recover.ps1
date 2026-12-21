param([Parameter(Mandatory)][ValidatePattern('^[a-zA-Z0-9_-]+\.enc$')][string]$Backup)
$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
if (!(Test-Path -LiteralPath "vault/$Backup")) {throw 'Missing backup'}
$name='recovery_'+[DateTime]::UtcNow.Ticks
docker compose exec -T db createdb -U postgres $name
if ($LASTEXITCODE) {throw 'Failed to create a fresh database'}
docker compose run --rm --no-deps -e "PGDATABASE=$name" app node server.js restore $Backup
if ($LASTEXITCODE) {throw 'Unable to restore the backup'}
docker compose exec -T db psql -U postgres -d $name -c "select count(*) as recovered_jobs from jobs;"
Write-Output "Recovery database $name is separate. The active database has not changed."
