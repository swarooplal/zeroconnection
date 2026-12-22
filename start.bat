@echo off
cd /d "%~dp0"
if not exist apps\api\.env (echo Run setup.bat first. & pause & exit /b 1)
if not exist node_modules\@zc\web (echo Installing new packages... & call npm install)
start "ZeroConnection API" cmd /k "npm run api:dev"
start "ZeroConnection Admin" cmd /k "npm run admin:dev"
start "ZeroConnection Web" cmd /k "npm run web:dev"
echo Starting... the website will open in your browser in a few seconds.
echo   Website (customers): http://localhost:5173
echo   Admin panel:         http://localhost:5174
timeout /t 8 >nul
start http://localhost:5173
start http://localhost:5174
