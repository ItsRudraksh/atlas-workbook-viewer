@echo off
setlocal
title Atlas Platform V2 - Native Windows Launcher
cd /d "%~dp0"

echo ========================================================
echo   Atlas Platform V2 - Trade & Competitive Intelligence
echo   Native Windows 11 Launcher (Zero Docker)
echo ========================================================
echo.

where node >nul 2>nul
if %errorlevel% neq 0 (
    echo [ERROR] Node.js is not installed or not in PATH.
    echo Download Node.js LTS from https://nodejs.org/ and re-run this script.
    pause
    exit /b 1
)

if not exist "node_modules" (
    echo [1/3] Installing dependencies...
    call npm install
    if %errorlevel% neq 0 (
        echo [ERROR] npm install failed.
        pause
        exit /b 1
    )
)

if not exist "dist\index.html" (
    echo [2/3] Building production bundle...
    call npm run build
    if %errorlevel% neq 0 (
        echo [ERROR] Production build failed.
        pause
        exit /b 1
    )
)

echo [3/3] Starting local Atlas V2 server on http://127.0.0.1:4173 ...
echo Press Ctrl+C in this window to stop Atlas.
start "" "http://127.0.0.1:4173"
call npx vite preview --host 127.0.0.1 --port 4173
endlocal
