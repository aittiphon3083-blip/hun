@echo off
cd /d "%~dp0\..\..\.."
set VITE_BASE_PATH=/setpulse/
set BASE_PATH=/setpulse
set NODE_ENV=production
set PORT=3000
set ALLOW_LOCAL_SQLSERVER=true

if not exist "node_modules" (
  echo Installing dependencies...
  call npm install
)

echo Building SetPulse for subpath /setpulse/ ...
call npx vite build

echo Build complete! Starting SetPulse server on port %PORT%...
node server.ts
