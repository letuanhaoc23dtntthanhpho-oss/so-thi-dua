# Tai ban sao luu moi nhat tu VPS ve may. Dung:  .\deploy\pull-backup.ps1 [-Dest D:\KHKT_Project\sao-luu-vps]
param([string]$Dest = 'D:\KHKT_Project\sao-luu-vps')
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$conf = Join-Path $here '.deploy.local.ps1'
if (-not (Test-Path $conf)) { throw "Thieu $conf" }
. $conf
$target = "$DeployUser@$DeployHost"
$sshOpts = @('-i', $DeployKey, '-p', "$DeployPort")
$scpOpts = @('-i', $DeployKey, '-P', "$DeployPort")
New-Item -ItemType Directory -Force $Dest | Out-Null

$db = (ssh @sshOpts $target 'ls -1t /srv/sotd/backups/sotd-db-*.dump | head -n 1').Trim()
if (-not $db) { throw 'Chua co ban sao luu tren VPS' }
$files = $db -replace 'sotd-db-', 'sotd-files-' -replace '\.dump$', '.tar.gz'
foreach ($f in @($db, $files)) {
  Write-Host "Tai $f ..."
  scp @scpOpts "${target}:$f" $Dest
  if ($LASTEXITCODE -ne 0) { throw "scp loi: $f" }
}
Write-Host "Da luu vao $Dest"
