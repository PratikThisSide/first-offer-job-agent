$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
npm test
if ($LASTEXITCODE) {throw 'Unit tests failed'}
docker compose exec -T app node scripts/checks/integration.js
if ($LASTEXITCODE) {throw 'Integration tests failed'}
$db = 'test_' + [DateTime]::UtcNow.Ticks
docker compose exec -T db createdb -U postgres $db
if ($LASTEXITCODE) {throw 'Could not create fixture database'}
try {
 docker compose run --rm --no-deps -e "PGDATABASE=$db" app node scripts/checks/workflow.js
 if ($LASTEXITCODE) {throw 'Workflow tests failed'}
} finally {
 docker compose exec -T db dropdb -U postgres $db
}
node scripts/checks/smoke.js
if ($LASTEXITCODE) {throw 'Edge smoke test failed'}
docker compose exec -T app node scripts/checks/formcheck.js
if ($LASTEXITCODE) {throw 'Browser worker tests failed'}
node scripts/checks/visual.js
if ($LASTEXITCODE) {throw 'Responsive checks failed'}
docker compose exec -T app node scripts/checks/delivery-check.js
if ($LASTEXITCODE) {throw 'Local delivery tests failed'}
docker compose exec -T app node scripts/checks/alert-check.js
if ($LASTEXITCODE) {throw 'Alert discovery tests failed'}

