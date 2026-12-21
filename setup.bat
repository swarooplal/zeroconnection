@echo off
cd /d "%~dp0"
echo Checking Node.js...
where node >nul 2>nul || (echo Node.js was not found. Install it from https://nodejs.org then run this again. & pause & exit /b 1)
node -e "process.exit(Number(process.versions.node.split('.')[0])>=20?0:1)" || (echo Your Node.js is too old. Install version 20 or newer from https://nodejs.org & pause & exit /b 1)
echo Installing packages (first time takes a few minutes)...
call npm install --no-audit --no-fund
if errorlevel 1 (echo npm install failed. Check your internet connection and try again. & pause & exit /b 1)
node scripts\setup.mjs
pause
