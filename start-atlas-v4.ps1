# Atlas Platform V4 - Native Windows 11 PowerShell Launcher (Zero Docker)
# Starts Spring Boot 3 backend (H2 dev profile on 127.0.0.1:8080) and Vite React 19 frontend (127.0.0.1:5173).
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

Write-Host "=================================================================" -ForegroundColor Cyan
Write-Host "  Atlas Platform V4 - Full-Stack Trade Intelligence (Zero Docker)" -ForegroundColor Cyan
Write-Host "  Native Windows 11 Development Launcher" -ForegroundColor Cyan
Write-Host "=================================================================" -ForegroundColor Cyan

# 1. Verify prerequisites (Java 21, Maven, Node.js 22+)
if (-not (Get-Command java -ErrorAction SilentlyContinue)) {
    Write-Host "[ERROR] Java 21 not found. Install Eclipse Temurin JDK 21 from https://adoptium.net/" -ForegroundColor Red
    exit 1
}
if (-not (Get-Command mvn -ErrorAction SilentlyContinue)) {
    Write-Host "[ERROR] Apache Maven not found. Install Maven and ensure 'mvn' is on PATH." -ForegroundColor Red
    exit 1
}
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    Write-Host "[ERROR] Node.js not found. Install Node.js 22 LTS from https://nodejs.org/" -ForegroundColor Red
    exit 1
}

# 2. Prompt or read bootstrap passwords from environment (no hardcoded passwords in git)
function Get-BootstrapPassword {
    param(
        [string]$EnvVar,
        [string]$Label
    )
    $existing = [Environment]::GetEnvironmentVariable($EnvVar)
    if (-not [string]::IsNullOrWhiteSpace($existing)) {
        return $existing
    }
    $sec = Read-Host "Enter dev password for $Label (min 8 chars)" -AsSecureString
    $bstr = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
    try {
        $plain = [System.Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr)
    } finally {
        [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
    }
    if ([string]::IsNullOrWhiteSpace($plain) -or $plain.Length -lt 8) {
        throw "Password for $Label must be at least 8 characters."
    }
    [Environment]::SetEnvironmentVariable($EnvVar, $plain, "Process")
    return $plain
}

Write-Host "[1/4] Checking bootstrap credentials (read from env or prompted)..." -ForegroundColor Yellow
$null = Get-BootstrapPassword -EnvVar "ATLAS_BOOTSTRAP_SUPERADMIN_PASSWORD" -Label "Rudraksh Kapoor (SUPER_ADMIN)"
$null = Get-BootstrapPassword -EnvVar "ATLAS_BOOTSTRAP_ADMIN_PASSWORD" -Label "Gautam (ADMIN)"
$null = Get-BootstrapPassword -EnvVar "ATLAS_BOOTSTRAP_SUBADMIN_PASSWORD" -Label "Abhishek (SUB_ADMIN)"

# 3. Install frontend dependencies if needed
if (-not (Test-Path "node_modules")) {
    Write-Host "[2/4] Installing frontend npm dependencies..." -ForegroundColor Yellow
    npm install
}

# 4. Prepare local data directory
$localDataDir = Join-Path $PSScriptRoot ".atlas-dev-data"
New-Item -ItemType Directory -Force -Path (Join-Path $localDataDir "parquet") | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $localDataDir "uploads") | Out-Null
$env:ATLAS_DATA_DIR = $localDataDir
$env:ATLAS_PARQUET_DIR = Join-Path $localDataDir "parquet"
$env:ATLAS_UPLOAD_DIR = Join-Path $localDataDir "uploads"

# 5. Start Spring Boot backend (H2 dev profile) in background process
Write-Host "[3/4] Starting Spring Boot backend (H2 dev profile) on http://127.0.0.1:8080 ..." -ForegroundColor Green
$backendDir = Join-Path $PSScriptRoot "backend"
$backendProc = Start-Process -FilePath "mvn" `
    -ArgumentList "spring-boot:run", "-Dspring-boot.run.profiles=dev" `
    -WorkingDirectory $backendDir `
    -PassThru `
    -NoNewWindow

try {
    # Wait briefly for backend readiness
    $ready = $false
    for ($i = 0; $i -lt 30; $i++) {
        Start-Sleep -Seconds 1
        try {
            $resp = Invoke-WebRequest -Uri "http://127.0.0.1:8080/api/v1/auth/me" -UseBasicParsing -TimeoutSec 2
            if ($resp.StatusCode -eq 200) {
                $ready = $true
                break
            }
        } catch {
            # Still starting up
        }
    }

    if ($ready) {
        Write-Host "      Backend API is online at http://127.0.0.1:8080" -ForegroundColor Green
    } else {
        Write-Host "      Backend is still warming up; launching Vite dev server..." -ForegroundColor Yellow
    }

    $frontendUrl = "http://127.0.0.1:5173"
    Write-Host "[4/4] Starting Vite React 19 frontend on $frontendUrl (Press Ctrl+C to stop)..." -ForegroundColor Green
    Start-Process $frontendUrl
    npm run dev
} finally {
    if ($backendProc -and -not $backendProc.HasExited) {
        Write-Host "Stopping Atlas V4 backend process..." -ForegroundColor Yellow
        Stop-Process -Id $backendProc.Id -Force -ErrorAction SilentlyContinue
    }
}
