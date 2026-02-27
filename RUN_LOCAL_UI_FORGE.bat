@echo oN
setlocal enabledelayedexpansion
title LOCAL UI FORGE (VERBOSE)
color 0A

echo.
echo ==========================================
echo   LOCAL UI FORGE - VERBOSE BOOT
echo ==========================================
echo.

REM ---- FORCE SCRIPT DIR ----
set ROOT=%~dp0
echo ROOT DIR: %ROOT%
echo.

REM ---- LOG FILE ----
set LOG=%ROOT%forge.log
echo LOGGING TO: %LOG%
echo.

echo ===== BOOT START ===== > "%LOG%"

REM ---- CHECK NODE ----
echo [1/8] Checking Node.js...
where node >> "%LOG%" 2>&1
if errorlevel 1 (
  echo ❌ Node.js NOT FOUND
  echo ❌ Node.js NOT FOUND >> "%LOG%"
  goto FAIL
)
node -v
echo Node OK >> "%LOG%"
echo.

REM ---- CHECK NPM ----
echo [2/8] Checking npm...
where npm >> "%LOG%" 2>&1
if errorlevel 1 (
  echo ❌ npm NOT FOUND
  goto FAIL
)
npm -v
echo npm OK >> "%LOG%"
echo.

REM ---- CHECK OLLAMA ----
echo [3/8] Checking Ollama...
where ollama >> "%LOG%" 2>&1
if errorlevel 1 (
  echo ❌ Ollama NOT FOUND
  goto FAIL
)
echo Ollama OK >> "%LOG%"
echo.

REM ---- CHECK PROJECT DIR ----
set PROJECT=%ROOT%flash-ui-local-llm
echo [4/8] Checking project folder:
echo %PROJECT%
if not exist "%PROJECT%" (
  echo ❌ PROJECT FOLDER NOT FOUND
  echo ❌ %PROJECT% missing >> "%LOG%"
  goto FAIL
)
echo Project folder OK >> "%LOG%"
echo.

REM ---- START OLLAMA ----
echo [5/8] Starting Ollama (new window)...
start "OLLAMA" cmd /k ollama serve
timeout /t 5
echo Ollama started >> "%LOG%"
echo.

REM ---- ENTER PROJECT ----
echo [6/8] Entering project folder...
cd /d "%PROJECT%"
if errorlevel 1 (
  echo ❌ FAILED TO CD INTO PROJECT
  goto FAIL
)
echo In project dir >> "%LOG%"
echo.

REM ---- INSTALL DEPS ----
if not exist node_modules (
  echo [7/8] Installing dependencies...
  call npm install >> "%LOG%" 2>&1
  if errorlevel 1 (
    echo ❌ npm install FAILED
    goto FAIL
  )
) else (
  echo [7/8] Dependencies already installed
)

echo Dependencies OK >> "%LOG%"
echo.

REM ---- START SERVER ----
echo [8/8] Starting UI Generator Server...
if not exist server\index.ts (
  echo ❌ server/index.ts NOT FOUND
  goto FAIL
)

start "UI GENERATOR" cmd /k node server/index.ts
timeout /t 3

REM ---- OPEN BROWSER ----
echo Opening browser...
start http://localhost:3333

echo.
echo ==========================================
echo   ✅ LOCAL UI FORGE IS RUNNING
echo ==========================================
echo.
echo If something breaks:
echo   - Check forge.log
echo   - Look at the open terminals
echo.
pause
exit /b

:FAIL
echo.
echo ==========================================
echo   ❌ BOOT FAILED
echo ==========================================
echo.
echo Check forge.log for details.
echo.
pause

