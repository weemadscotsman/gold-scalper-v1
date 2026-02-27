Clear-Host
Write-Host "==========================================" -ForegroundColor Cyan
Write-Host " LOCAL UI FORGE - POWERSHELL BOOT" -ForegroundColor Cyan
Write-Host "==========================================" -ForegroundColor Cyan
Write-Host ""

$ROOT = Split-Path -Parent $MyInvocation.MyCommand.Path
Write-Host "ROOT DIR:" $ROOT -ForegroundColor Yellow

$PROJECT = Join-Path $ROOT "flash-ui-local-llm"

# ---- CHECK NODE ----
Write-Host "`n[1/6] Checking Node.js..." -ForegroundColor Green
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    Write-Host "❌ Node.js not found" -ForegroundColor Red
    Pause
    exit
}
node -v

# ---- CHECK NPM ----
Write-Host "`n[2/6] Checking npm..." -ForegroundColor Green
npm -v

# ---- CHECK OLLAMA ----
Write-Host "`n[3/6] Checking Ollama..." -ForegroundColor Green
if (-not (Get-Command ollama -ErrorAction SilentlyContinue)) {
    Write-Host "❌ Ollama not found" -ForegroundColor Red
    Pause
    exit
}

# ---- CHECK PROJECT ----
Write-Host "`n[4/6] Checking project folder..." -ForegroundColor Green
if (-not (Test-Path $PROJECT)) {
    Write-Host "❌ Project folder not found:" $PROJECT -ForegroundColor Red
    Pause
    exit
}
Set-Location $PROJECT

# ---- START OLLAMA ----
Write-Host "`n[5/6] Starting Ollama..." -ForegroundColor Green
Start-Process powershell -ArgumentList "-NoExit", "-Command", "ollama serve"
Start-Sleep -Seconds 5

# ---- INSTALL DEPS ----
if (-not (Test-Path "node_modules")) {
    Write-Host "`nInstalling dependencies..." -ForegroundColor Yellow
    npm install
}

# ---- START SERVER ----
Write-Host "`n[6/6] Starting UI Generator Server..." -ForegroundColor Green
Start-Process powershell -ArgumentList "-NoExit", "-Command", "node server/index.ts"

Start-Sleep -Seconds 2

# ---- OPEN BROWSER ----
Write-Host "`nOpening browser at http://localhost:3333" -ForegroundColor Cyan
Start-Process "http://localhost:3333"

Write-Host "`n✅ LOCAL UI FORGE IS RUNNING" -ForegroundColor Green
Write-Host "Leave these windows open." -ForegroundColor Green
Pause
