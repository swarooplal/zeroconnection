@echo off
cd /d "%~dp0"
if not exist apps\api\.env (echo Run setup.bat first. & pause & exit /b 1)
start "ZeroConnection API" cmd /k "npm run api:dev"
start "ZeroConnection Admin" cmd /k "npm run admin:dev"
echo Starting... the admin panel will open in your browser in a few seconds.
timeout /t 8 >nul
start http://localhost:5174
