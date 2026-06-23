# Install and run MySQL on Windows for the OCR project.
# Run in PowerShell (as Administrator if you want to install MySQL system-wide):
#   Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned -Force
#   .\scripts\setup-mysql-windows.ps1

$ErrorActionPreference = "Stop"
$projectRoot = Split-Path -Parent (Split-Path -Parent $PSCommandPath)
Set-Location $projectRoot

Write-Host "=== MySQL setup for OCR project ===" -ForegroundColor Cyan

# 1) Install MySQL via winget if not already installed
$mysqlService = Get-Service -Name "MySQL*" -ErrorAction SilentlyContinue
if (-not $mysqlService) {
    Write-Host "MySQL not detected. Installing via winget..." -ForegroundColor Yellow
    try {
        winget install Oracle.MySQL --accept-package-agreements --accept-source-agreements
    } catch {
        Write-Host "Winget install failed or was cancelled. You can:" -ForegroundColor Red
        Write-Host "  1. Install MySQL manually: https://dev.mysql.com/downloads/installer/"
        Write-Host "  2. Or install App Installer from Microsoft Store and run this script again."
        exit 1
    }
    Write-Host "Install finished. You may need to complete MySQL configuration (set root password) from the Start menu (MySQL) and then run this script again to start the service and create the database."
    exit 0
}

# 2) Start MySQL service
$mysqlService = Get-Service -Name "MySQL*" -ErrorAction SilentlyContinue | Select-Object -First 1
$name = $mysqlService.Name
if ($mysqlService.Status -ne "Running") {
    Write-Host "Starting MySQL service: $name" -ForegroundColor Yellow
    Start-Service -Name $name
    Start-Sleep -Seconds 3
}
Write-Host "MySQL service is running." -ForegroundColor Green

# 3) Ensure .env exists
$envPath = Join-Path $projectRoot ".env"
$envExample = Join-Path $projectRoot ".env.example"
if (-not (Test-Path $envPath)) {
    Copy-Item $envExample $envPath
    Write-Host "Created .env from .env.example. Edit .env and set MYSQL_PASSWORD if you set a root password during MySQL setup." -ForegroundColor Yellow
}

# 4) Create database (if mysql.exe is available)
$env:Path = [System.Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path", "User")
$mysqlPaths = @(
    "C:\Program Files\MySQL\MySQL Server 8.4\bin",
    "C:\Program Files\MySQL\MySQL Server 8.0\bin",
    "C:\Program Files\MySQL\MySQL Server 9.0\bin"
)
foreach ($p in $mysqlPaths) { if (Test-Path $p) { $env:Path = "$p;$env:Path"; break } }
$mysqlExe = Get-Command mysql -ErrorAction SilentlyContinue
if ($mysqlExe) {
    $envLines = Get-Content $envPath -Raw
    $db = "ocr_statements"
    if ($envLines -match "MYSQL_DATABASE=(\S+)") { $db = $Matches[1].Trim() }
    $pass = ""
    if ($envLines -match "MYSQL_PASSWORD=(.*)") { $pass = $Matches[1].Trim().Trim('"').Trim("'") }
    Write-Host "Creating database: $db" -ForegroundColor Yellow
    if ($pass) { $env:MYSQL_PWD = $pass }
    & mysql -u root -e "CREATE DATABASE IF NOT EXISTS $db;" 2>$null
    $env:MYSQL_PWD = $null
    if ($LASTEXITCODE -eq 0) { Write-Host "Database ready." -ForegroundColor Green } else { Write-Host "Could not create database. Set MYSQL_PASSWORD in .env if you set a root password, then run: npm run db:migrate" -ForegroundColor Yellow }
} else {
    Write-Host "mysql.exe not found. Create the database after MySQL is running: mysql -u root -e ""CREATE DATABASE ocr_statements;""" -ForegroundColor Yellow
}

# 5) Run migrations
Write-Host "Running migrations..." -ForegroundColor Yellow
node scripts/run-migrations.js
if ($LASTEXITCODE -eq 0) {
    Write-Host "Done. You can run: npm run dev" -ForegroundColor Green
} else {
    Write-Host "Migrations failed. Check .env (MYSQL_PASSWORD, MYSQL_DATABASE) and that the database exists." -ForegroundColor Red
}
