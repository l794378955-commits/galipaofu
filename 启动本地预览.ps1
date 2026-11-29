$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw '请先安装 Node.js 24 或使用本机已安装的 Node.js。' }
$databaseFile = Join-Path $PSScriptRoot 'private-data\care.sqlite'
if (-not (Test-Path -LiteralPath $databaseFile)) {
    $accessFile = Join-Path $PSScriptRoot 'private-data\local-access.txt'
    node server/manage.mjs bootstrap $accessFile
    if ($LASTEXITCODE -ne 0) { throw '创建本地账号失败，请查看提示。' }
    Write-Host "首次登录凭据保存在 $accessFile，请妥善保管。"
}
Write-Host '本地预览 http://127.0.0.1:8787/；关闭本进程后预览与后台提醒停止。'
node server/app.mjs
