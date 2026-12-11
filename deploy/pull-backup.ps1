# Tai ban sao luu moi nhat tu VPS ve may. Dung:  .\deploy\pull-backup.ps1 [-Dest <thu-muc>]
# Luu y: ban sao luu chua du lieu ca nhan cua hoc sinh - giu thu muc dich an toan, khong chia se.
param([string]$Dest = '')
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$conf = Join-Path $here '.deploy.local.ps1'
if (-not (Test-Path $conf)) { throw "Thieu $conf" }
. $conf
# Thu muc dich: -Dest > $BackupDest trong .deploy.local.ps1 > $HOME\sao-luu-vps
if (-not $Dest) { if ($BackupDest) { $Dest = $BackupDest } else { $Dest = Join-Path $HOME 'sao-luu-vps' } }
$target = "$DeployUser@$DeployHost"
$sshOpts = @('-i', $DeployKey, '-p', "$DeployPort", '-o', 'ServerAliveInterval=30')
$scpOpts = @('-i', $DeployKey, '-P', "$DeployPort", '-o', 'ServerAliveInterval=30')
New-Item -ItemType Directory -Force $Dest | Out-Null

# PowerShell 5.1: chi dua vao $LASTEXITCODE cho lenh ssh/scp
$ErrorActionPreference = 'Continue'
$db = ssh @sshOpts $target 'ls -1t /srv/sotd/backups/sotd-db-*.dump 2>/dev/null | head -n 1'
if ($LASTEXITCODE -ne 0) { throw 'Khong ket noi duoc VPS' }
if (-not $db) { throw 'Chua co ban sao luu tren VPS' }
$db = "$db".Trim()
$files = $db -replace 'sotd-db-', 'sotd-files-' -replace '\.dump$', '.tar.gz'
$list = @($db)
$hasFiles = ssh @sshOpts $target "test -f '$files' && echo yes"
if ("$hasFiles".Trim() -eq 'yes') { $list += $files } else { Write-Warning "Khong co goi files di kem: $files" }
foreach ($f in $list) {
  Write-Host "Tai $f ..."
  scp @scpOpts "${target}:$f" $Dest
  if ($LASTEXITCODE -ne 0) { throw "scp loi: $f" }
}
Write-Host "Da luu vao $Dest"
