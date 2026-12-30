@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Install Node.js 22+ from https://nodejs.org/ && pause && exit /b 1)
if not exist "node_modules\playwright-core\package.json" (
 call npm ci --ignore-scripts --no-audit --no-fund
 if errorlevel 1 (pause & exit /b 1)
)
node studio.mjs
if errorlevel 1 pause
