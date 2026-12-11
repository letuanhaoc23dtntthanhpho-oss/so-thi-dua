# Sao chep thanh deploy/.deploy.local.ps1 (file nay bi gitignore) va dien gia tri that.
# KHONG commit file that: no chua dia chi may chu.
$DeployHost = '<dia-chi-ip-hoac-ten-may-chu>'
$DeployPort = 22
$DeployUser = '<ten-tai-khoan-deploy>'
$DeployKey  = "$env:USERPROFILE\.ssh\id_ed25519"
# Tuy chon: thu muc luu ban sao luu tai ve (pull-backup.ps1); bo trong thi dung $HOME\sao-luu-vps
# $BackupDest = 'D:\sao-luu-vps'
