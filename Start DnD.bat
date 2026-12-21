@echo off
rem Double-click to start D&D Digital on Windows.
rem First run: installs Node.js (via winget) if needed, then the app's packages.
rem Every run: builds the app, starts the game server and opens it in your browser.
setlocal
title D^&D Digital
cd /d "%~dp0"

set "PNPM_VERSION=10.28.0"
set "PORT_NUM=8787"
if defined PORT set "PORT_NUM=%PORT%"

rem --- Latest version of the game -----------------------------------------
where git >nul 2>nul
if not errorlevel 1 if exist ".git" (
  echo Getting the latest version...
  git pull --ff-only
)

rem --- Node.js -------------------------------------------------------------
where node >nul 2>nul
if errorlevel 1 if exist "%ProgramFiles%\nodejs\node.exe" set "PATH=%ProgramFiles%\nodejs;%PATH%"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Installing Node.js LTS with winget...
  where winget >nul 2>nul
  if errorlevel 1 (
    echo.
    echo winget is not available on this PC. Install Node.js LTS from https://nodejs.org
    echo then double-click this file again.
    start "" https://nodejs.org/en/download
    pause
    exit /b 1
  )
  winget install --id OpenJS.NodeJS.LTS -e --accept-package-agreements --accept-source-agreements
  set "PATH=%ProgramFiles%\nodejs;%PATH%"
)
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo Node.js was installed but this window cannot see it yet.
  echo Close this window and double-click "Start DnD.bat" again.
  pause
  exit /b 1
)

for /f "tokens=1 delims=v." %%v in ('node --version') do set "NODE_MAJOR=%%v"
if %NODE_MAJOR% LSS 22 (
  echo Node.js 22 or newer is needed. Updating Node.js LTS with winget...
  winget upgrade --id OpenJS.NodeJS.LTS -e --accept-package-agreements --accept-source-agreements
  echo Close this window and double-click "Start DnD.bat" again.
  pause
  exit /b 1
)

rem --- pnpm (run through npx, so nothing needs installing as administrator) --
set "PNPM=npx --yes pnpm@%PNPM_VERSION%"

rem --- Settings file -------------------------------------------------------
if not exist ".env" if exist ".env.example" copy ".env.example" ".env" >nul

rem --- Packages ------------------------------------------------------------
echo Checking the app's packages (the first time takes a few minutes)...
call %PNPM% install --frozen-lockfile
if errorlevel 1 (
  echo.
  echo Installing packages failed. Check your internet connection and try again.
  pause
  exit /b 1
)

rem --- Open the browser once the server answers -----------------------------
start "" /min powershell -NoProfile -WindowStyle Hidden -Command ^
  "$u='http://localhost:%PORT_NUM%'; for($i=0;$i -lt 300;$i++){ try { Invoke-WebRequest ($u+'/api/health') -UseBasicParsing -TimeoutSec 2 | Out-Null; Start-Process $u; break } catch { Start-Sleep -Seconds 2 } }"

echo.
echo Starting D^&D Digital. Your browser opens when it is ready.
echo The TV and phones on your Wi-Fi can use the network address printed below.
echo Close this window to stop the game.
echo.
call %PNPM% serve
echo.
echo The game server stopped.
pause
