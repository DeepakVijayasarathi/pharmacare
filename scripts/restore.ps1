param([Parameter(Mandatory=$true)][string]$BackupFile)
$ErrorActionPreference = 'Stop'
$resolvedBackup = (Resolve-Path -LiteralPath $BackupFile).Path
$projectRoot = Split-Path -Parent $PSScriptRoot
$databaseLine = Get-Content -LiteralPath (Join-Path $projectRoot '.env') | Where-Object { $_ -match '^DATABASE_URL=' } | Select-Object -First 1
$databaseUrl = ($databaseLine -replace '^DATABASE_URL=', '').Trim('"')
if ($databaseUrl -notmatch '^postgres(?:ql)?://(?<dbuser>[^:]+):(?<dbpass>.+)@(?<dbhost>[^:/]+):(?<dbport>\d+)/(?<dbname>[^?]+)') { throw 'DATABASE_URL format is not supported.' }
$dbUser = $Matches['dbuser']; $dbPass = $Matches['dbpass']; $dbHost = $Matches['dbhost']; $dbPort = $Matches['dbport']; $dbName = $Matches['dbname']
$pgRestore = (Get-Command pg_restore -ErrorAction SilentlyContinue).Source
if (-not $pgRestore) { $pgRestore = 'C:\Program Files\PostgreSQL\19\bin\pg_restore.exe' }
if (-not (Test-Path -LiteralPath $pgRestore)) { throw 'PostgreSQL 19 pg_restore was not found.' }
Write-Warning 'Restore replaces database objects. Stop the application and confirm the selected backup before continuing.'
$confirmation = Read-Host "Type RESTORE to restore $resolvedBackup"
if ($confirmation -ne 'RESTORE') { throw 'Restore cancelled.' }
$env:PGPASSWORD = $dbPass
& $pgRestore --host=$dbHost --port=$dbPort --username=$dbUser --dbname=$dbName --clean --if-exists --no-owner $resolvedBackup
$env:PGPASSWORD = $null
if ($LASTEXITCODE -ne 0) { throw 'Restore failed.' }
Write-Output 'Restore completed. Run npm run db:migrate before restarting the application.'
