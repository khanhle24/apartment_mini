# Sao lưu / khôi phục database phát triển của Chung Cư Mini.
#   Sao lưu:    npm run db:backup                    -> backups\chungcu-<thời gian>.dump (giữ 14 bản mới nhất)
#   Khôi phục:  npm run db:restore -- -File backups\chungcu-....dump
# Khôi phục KHÔNG ghi đè DB đang dùng: luôn tạo DB mới chungcu_restore_<thời gian> để kiểm tra trước.
param(
    [ValidateSet('backup', 'restore')]
    [string]$Action = 'backup',
    [string]$File,
    [int]$Keep = 14,
    [string]$PostgresBin = 'C:\Program Files\PostgreSQL\18\bin'
)

$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$backupDir = Join-Path $root 'backups'
$port = '55433'
$dbUser = 'chungcu'
$dbName = 'chungcu'
$env:PGPASSWORD = 'chungcu-dev'  # Mật khẩu DB phát triển, khớp scripts/db-local.ps1
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'

if ($Action -eq 'backup') {
    New-Item -ItemType Directory -Path $backupDir -Force | Out-Null
    $target = Join-Path $backupDir "chungcu-$stamp.dump"
    & (Join-Path $PostgresBin 'pg_dump.exe') -h 127.0.0.1 -p $port -U $dbUser -d $dbName -Fc --no-owner -f $target
    if ($LASTEXITCODE -ne 0) { throw 'pg_dump thất bại. Database đã bật chưa? (npm run db:start)' }
    $size = [math]::Round((Get-Item $target).Length / 1KB, 1)
    Write-Output "Đã sao lưu: $target ($size KB)"

    # Xóa bớt bản cũ, chỉ giữ $Keep bản mới nhất
    Get-ChildItem $backupDir -Filter 'chungcu-*.dump' | Sort-Object LastWriteTime -Descending |
        Select-Object -Skip $Keep | ForEach-Object { Remove-Item $_.FullName; Write-Output "Đã xóa bản cũ: $($_.Name)" }
    exit 0
}

if (-not $File -or -not (Test-Path -LiteralPath $File)) { throw 'Cần -File trỏ tới một bản sao lưu .dump' }
$restoreDb = "chungcu_restore_$($stamp -replace '-', '_')"
& (Join-Path $PostgresBin 'psql.exe') -X -w -h 127.0.0.1 -p $port -U $dbUser -d postgres -c "CREATE DATABASE $restoreDb"
if ($LASTEXITCODE -ne 0) { throw 'Không tạo được database khôi phục' }
& (Join-Path $PostgresBin 'pg_restore.exe') -h 127.0.0.1 -p $port -U $dbUser -d $restoreDb --no-owner --exit-on-error $File
if ($LASTEXITCODE -ne 0) { throw 'pg_restore thất bại' }
Write-Output "Đã khôi phục vào database mới: $restoreDb"
Write-Output "Kiểm tra xong, muốn dùng thì đổi DATABASE_URL trong backend/.env sang $restoreDb."
