# Cap nhat phien ban len VPS. Dung:  .\deploy\deploy.ps1 [-Ref <nhanh|commit>]
# Can deploy/.deploy.local.ps1 (xem .deploy.local.example.ps1).
param([string]$Ref = 'HEAD')
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$conf = Join-Path $here '.deploy.local.ps1'
if (-not (Test-Path $conf)) { throw "Thieu $conf - sao chep tu .deploy.local.example.ps1 va dien gia tri." }
. $conf
foreach ($n in 'DeployHost', 'DeployPort', 'DeployUser', 'DeployKey') {
  if (-not (Get-Variable -Name $n -ValueOnly -ErrorAction SilentlyContinue)) { throw "Thieu bien $n trong .deploy.local.ps1" }
}

$repo = Split-Path -Parent $here
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$tarName = "sotd-$stamp.tar.gz"
$tar = Join-Path $env:TEMP $tarName
$target = "$DeployUser@$DeployHost"
$alive = @('-o', 'ServerAliveInterval=30', '-o', 'ServerAliveCountMax=6')
$sshOpts = @('-i', $DeployKey, '-p', "$DeployPort") + $alive
$scpOpts = @('-i', $DeployKey, '-P', "$DeployPort") + $alive

Push-Location $repo
try {
  $sha = (git rev-parse --short $Ref).Trim()
  if ($Ref -eq 'HEAD' -and (git status --porcelain --untracked-files=no)) {
    Write-Warning 'Co thay doi CHUA COMMIT - phan do se KHONG duoc deploy (chi deploy ban da commit).'
  }
  Write-Host "Dong goi $Ref ($sha)..."
  git archive --format=tar.gz -o $tar $Ref
  if ($LASTEXITCODE -ne 0) { throw 'git archive loi' }
} finally { Pop-Location }

# Windows PowerShell 5.1 coi dong stderr cua lenh ngoai (vd tien do docker build) la loi khi
# ErrorActionPreference = Stop; o phan goi ssh/scp chi dua vao $LASTEXITCODE.
$ErrorActionPreference = 'Continue'
try {
  ssh @sshOpts $target 'mkdir -p /srv/sotd/incoming'
  if ($LASTEXITCODE -ne 0) { throw 'Khong ket noi duoc VPS' }
  scp @scpOpts $tar "${target}:/srv/sotd/incoming/$tarName"
  if ($LASTEXITCODE -ne 0) { throw 'scp loi' }
  # remote-run.sh chay deploy tach khoi phien ssh: rot mang giua chung thi deploy van chay tiep tren VPS.
  $remote = "cd /srv/sotd/incoming && rm -rf deploy && tar -xzf $tarName deploy && bash deploy/remote-run.sh /srv/sotd/incoming/$tarName"
  ssh @sshOpts $target $remote
  if ($LASTEXITCODE -ne 0) { throw 'remote-deploy that bai (xem thong bao o tren)' }
  Write-Host "Trien khai $sha xong."
} finally {
  Remove-Item $tar -ErrorAction SilentlyContinue
}
