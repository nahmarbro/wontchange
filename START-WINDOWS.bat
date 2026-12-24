@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not on this computer yet. Get it from https://nodejs.org, install it, then open this again.
  pause
  exit /b 1
)
node start.mjs
pause
