@echo off
setlocal
title MAYDAY Pacific - Local Test Server
cd /d "%~dp0" || goto failed
where node.exe >nul 2>&1 || goto missing
where npm.cmd >nul 2>&1 || goto missing

echo Checking local game and crew relay...
node -e "Promise.all(['http://127.0.0.1:4173/','http://127.0.0.1:5174/health'].map(url=>fetch(url,{signal:AbortSignal.timeout(2000)}))).then(async ([game,relay])=>{if(!(await game.text()).includes('MAYDAY: PACIFIC')||!(await relay.json()).ok)process.exitCode=1}).catch(()=>process.exitCode=1)"
if not errorlevel 1 goto running

if not exist "node_modules\.bin\vite.cmd" (
  echo Installing project dependencies...
  call npm.cmd ci
  if errorlevel 1 goto failed
)
echo Building MAYDAY Pacific...
call npm.cmd run build
if errorlevel 1 goto failed
echo Keep this window open to play. Press Ctrl+C to stop the server.
call npm.cmd run lan -- --open
if errorlevel 1 goto failed
exit /b 0

:running
echo Already running at http://127.0.0.1:4173/
start "" "http://127.0.0.1:4173/"
exit /b 0

:missing
echo Install Node.js 24 with npm, then try again.
:failed
echo The local game could not start. Check the messages above.
pause
exit /b 1
