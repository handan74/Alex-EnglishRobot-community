@echo off
setlocal
cd /d "%~dp0"
node -e "if(+process.versions.node.split('.')[0] < 24)process.exit(1)" >nul 2>nul
if errorlevel 1 (
  echo Please install Node.js 24 or newer, then launch this file again.
  pause
  exit /b 1
)
node dependencies.js >nul 2>nul
if errorlevel 1 (
  echo Installing dependencies from the npm registry. Choose ChatGPT or an API key in the console.
  call npm.cmd ci --omit=dev --no-fund --no-audit --ignore-scripts
  if not errorlevel 1 node dependencies.js
  if errorlevel 1 (
    echo Setup failed. Check your network and double-click Start.cmd again.
    pause
    exit /b 1
  )
)
node preview.js --open
if errorlevel 1 pause
