@echo off
setlocal
cd /d "%~dp0"
node -e "if(+process.versions.node.split('.')[0] < 24)process.exit(1)" >nul 2>nul
if errorlevel 1 (
  echo Please install Node.js 24 or newer.
  pause
  exit /b 1
)
node dependencies.js >nul 2>nul
if errorlevel 1 (
  call npm.cmd ci --omit=dev --no-fund --no-audit --ignore-scripts
  if not errorlevel 1 node dependencies.js
  if errorlevel 1 (
    echo Setup failed. Check your network and try again.
    pause
    exit /b 1
  )
)
node preview.js --open wechat
if errorlevel 1 pause
