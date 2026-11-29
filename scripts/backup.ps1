$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$envFile = Join-Path $projectRoot '.env'
$databaseLine = Get-Content -LiteralPath $envFile | Where-Object { $_ -match '^DATABASE_URL=' } | Select-Object -First 1
if (-not $databaseLine) { throw 'DATABASE_URL is missing from .env' }
$databaseUrl = ($databaseLine -replace '^DATABASE_URL=', '').Trim('"')
if ($databaseUrl -notmatch '^postgres(?:ql)?://(?<dbuser>[^:]+):(?<dbpass>.+)@(?<dbhost>[^:/]+):(?<dbport>\d+)/(?<dbname>[^?]+)') { throw 'DATABASE_URL format is not supported.' }
$dbUser = $Matches['dbuser']; $dbPass = $Matches['dbpass']; $dbHost = $Matches['dbhost']; $dbPort = $Matches['dbport']; $dbName = $Matches['dbname']
$backupDir = Join-Path $projectRoot 'backups'
New-Item -ItemType Directory -Force -Path $backupDir | Out-Null
$pgDump = (Get-Command pg_dump -ErrorAction SilentlyContinue).Source
if (-not $pgDump) { $pgDump = 'C:\Program Files\PostgreSQL\19\bin\pg_dump.exe' }
if (-not (Test-Path -LiteralPath $pgDump)) { throw 'PostgreSQL 19 pg_dump was not found.' }
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$target = Join-Path $backupDir "pharmacare-$stamp.dump"
$env:PGPASSWORD = $dbPass
& $pgDump --host=$dbHost --port=$dbPort --username=$dbUser --dbname=$dbName --format=custom --no-owner --file=$target
$env:PGPASSWORD = $null
if ($LASTEXITCODE -ne 0) { throw 'Backup failed.' }
Write-Output "Backup created: $target"
