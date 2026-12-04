@echo off
cd /d "%~dp0\..\.."
set NODE_ENV=production
set PORT=3000
set ALLOW_LOCAL_SQLSERVER=true

if not exist "node_modules" (
  echo Installing dependencies...
  call npm install
)

if not exist "dist" (
  echo Building production bundle...
  call npm run build
)

echo Starting SetPulse Stock Alert server on port %PORT%...
node server.ts
