# Atlas Platform V2 - Native Windows 11 PowerShell Launcher (Zero Docker)
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

Write-Host "========================================================" -ForegroundColor Cyan
Write-Host "  Atlas Platform V2 - Trade & Competitive Intelligence" -ForegroundColor Cyan
Write-Host "  Native Windows 11 Launcher (Zero Docker)" -ForegroundColor Cyan
Write-Host "========================================================" -ForegroundColor Cyan

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    Write-Host "[ERROR] Node.js not found. Install Node.js LTS from https://nodejs.org/" -ForegroundColor Red
    exit 1
}

if (-not (Test-Path "node_modules")) {
    Write-Host "[1/3] Installing dependencies..." -ForegroundColor Yellow
    npm install
}

if (-not (Test-Path "dist\index.html")) {
    Write-Host "[2/3] Building production bundle..." -ForegroundColor Yellow
    npm run build
}

$url = "http://127.0.0.1:4173"
Write-Host "[3/3] Starting Atlas V2 on $url (Press Ctrl+C to stop)..." -ForegroundColor Green
Start-Process $url
npx vite preview --host 127.0.0.1 --port 4173
