# PostgreSQL cục bộ cho môi trường phát triển của Chung Cư Mini.
# Lần đầu: tạo cụm dữ liệu tại .pgdata, tạo database "chungcu". Những lần sau: chỉ bật/tắt.
param(
    [ValidateSet('start', 'stop', 'status')]
    [string]$Action = 'start',
    [string]$PostgresBin = 'C:\Program Files\PostgreSQL\18\bin'
)

$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$dataDir = Join-Path $root '.pgdata'
$logFile = Join-Path $root '.pgdata.log'
$port = '55433'
$dbUser = 'chungcu'
$dbName = 'chungcu'
# Mật khẩu chỉ dùng cho môi trường phát triển, khớp với backend/.env.example
$dbPassword = 'chungcu-dev'

$pgCtl = Join-Path $PostgresBin 'pg_ctl.exe'
if (-not (Test-Path -LiteralPath $pgCtl)) {
    throw "Không tìm thấy PostgreSQL tại $PostgresBin. Truyền -PostgresBin 'đường dẫn\bin'."
}
$initialized = Test-Path -LiteralPath (Join-Path $dataDir 'PG_VERSION')

if ($Action -eq 'status') {
    if (-not $initialized) { Write-Output 'Chưa khởi tạo. Chạy: npm run db:start'; exit 0 }
    & $pgCtl -D $dataDir status; exit 0
}

if ($Action -eq 'stop') {
    if ($initialized) { & $pgCtl -D $dataDir -m fast -w stop }
    exit 0
}

if (-not $initialized) {
    $pwFile = Join-Path $env:TEMP "chungcu-pw-$PID.tmp"
    [System.IO.File]::WriteAllText($pwFile, "$dbPassword`n", [System.Text.UTF8Encoding]::new($false))
    try {
        & (Join-Path $PostgresBin 'initdb.exe') -D $dataDir -U $dbUser --encoding=UTF8 --locale=C `
            --auth-host=scram-sha-256 --auth-local=scram-sha-256 "--pwfile=$pwFile"
        if ($LASTEXITCODE -ne 0) { throw 'initdb thất bại.' }
    } finally { Remove-Item -LiteralPath $pwFile -Force -ErrorAction SilentlyContinue }
}

& $pgCtl -D $dataDir status *> $null
if ($LASTEXITCODE -ne 0) {
    # Chạy pg_ctl trong tiến trình riêng để server không giữ stdout của cửa sổ hiện tại.
    Start-Process -FilePath $pgCtl -WindowStyle Hidden -ArgumentList @(
        '-D', "`"$dataDir`"", '-l', "`"$logFile`"", '-o', "`"-p $port -c listen_addresses=127.0.0.1`"", 'start')
    $ready = $false
    for ($i = 0; $i -lt 30 -and -not $ready; $i++) {
        Start-Sleep -Seconds 1
        & (Join-Path $PostgresBin 'pg_isready.exe') -h 127.0.0.1 -p $port *> $null
        $ready = ($LASTEXITCODE -eq 0)
    }
    if (-not $ready) { throw "Không bật được PostgreSQL. Xem $logFile" }
}

$env:PGPASSWORD = $dbPassword
$psql = Join-Path $PostgresBin 'psql.exe'
# DB chính và DB riêng cho `npm test` (bị xóa dữ liệu mỗi lần chạy test)
foreach ($name in @($dbName, "${dbName}_test")) {
    $exists = & $psql -X -w -h 127.0.0.1 -p $port -U $dbUser -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname='$name'"
    if ($exists -ne '1') {
        & $psql -X -w -h 127.0.0.1 -p $port -U $dbUser -d postgres -c "CREATE DATABASE $name"
    }
}
Write-Output "PostgreSQL đang chạy: postgresql://${dbUser}:***@127.0.0.1:${port}/${dbName}"
