# Script: build check and API smoke test
$ErrorActionPreference = "Stop"
$ProjectRoot = Split-Path -Parent $PSScriptRoot
Set-Location $ProjectRoot

Write-Host "=== Node ===" -ForegroundColor Cyan
node -v
npm -v

Write-Host "`n=== Install ===" -ForegroundColor Cyan
if (Test-Path (Join-Path $ProjectRoot "server\node_modules\better-sqlite3")) {
  Write-Host "Removing outdated native dependencies..." -ForegroundColor Yellow
  Remove-Item -Recurse -Force (Join-Path $ProjectRoot "server\node_modules") -ErrorAction SilentlyContinue
  Remove-Item -Force (Join-Path $ProjectRoot "server\package-lock.json") -ErrorAction SilentlyContinue
}
npm install
npm install --prefix server
npm install --prefix client

Write-Host "`n=== Build server ===" -ForegroundColor Cyan
npm run build --prefix server

Write-Host "`n=== Build client ===" -ForegroundColor Cyan
npm run build --prefix client

Write-Host "`n=== Start server (test) ===" -ForegroundColor Cyan
$job = Start-Job -ArgumentList $ProjectRoot -ScriptBlock {
  param($Root)
  Set-Location $Root
  npm run dev --prefix server 2>&1
}
Start-Sleep -Seconds 5

try {
  $schedule = Invoke-RestMethod -Uri "http://localhost:3001/api/schedule?location=putilkovo"
  Write-Host "GET /api/schedule: OK (days: $($schedule.schedule.Count))" -ForegroundColor Green

  $body = Get-Content -Path $bodyPath -Raw -Encoding UTF8
  $add = Invoke-RestMethod -Method POST -Uri "http://localhost:3001/api/request" `
    -ContentType "application/json; charset=utf-8" -Body (@{ text = "Добавить Иван Петров понедельник 09:00"; location = "putilkovo" } | ConvertTo-Json -Compress)
  Write-Host "POST /api/request: $($add.message)" -ForegroundColor $(if ($add.success) { "Green" } else { "Red" })
} catch {
  Write-Host "API test failed: $_" -ForegroundColor Red
} finally {
  Stop-Job $job -ErrorAction SilentlyContinue
  Remove-Job $job -Force -ErrorAction SilentlyContinue
  Get-NetTCPConnection -LocalPort 3001 -ErrorAction SilentlyContinue |
    ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }
}

Write-Host "`n=== Done ===" -ForegroundColor Cyan
