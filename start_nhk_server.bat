@echo off
setlocal
title NHK System Server Starter
color 0a

echo ==========================================
echo     Starting NHK Approval System
echo ==========================================

:: Detect IPv4 (skip 169.254 / loopback) via PowerShell; fallback to 127.0.0.1
set "IP="
for /f "usebackq tokens=* delims=" %%A in (`powershell -NoLogo -NoProfile -Command "(Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -notlike '169.254.*' -and $_.IPAddress -ne '127.0.0.1' } | Select-Object -First 1 -ExpandProperty IPAddress)"`) do set "IP=%%A"
if not defined IP set "IP=127.0.0.1"
echo.
echo Detected Local IP: %IP%
echo.

:: Write frontend\.env.local (default use current host; set USE_IP_OVERRIDE=1 to hardcode IP)
set "FRONT_ENV=frontend\.env.local"
set "USE_IP_OVERRIDE=0"
if "%USE_IP_OVERRIDE%"=="1" goto write_front_env_ip
echo [config] Writing %FRONT_ENV% to use current host - no hardcoded IP...
>"%FRONT_ENV%" echo VITE_API_BASE_URL=
>>"%FRONT_ENV%" echo VITE_AAD_REDIRECT_URI=
goto write_front_env_done

:write_front_env_ip
echo [config] Writing %FRONT_ENV% with current IP...
>"%FRONT_ENV%" echo VITE_API_BASE_URL=http://%IP%:5000/api
>>"%FRONT_ENV%" echo VITE_AAD_REDIRECT_URI=http://%IP%:5173/auth/callback

:write_front_env_done
>>"%FRONT_ENV%" echo VITE_AAD_TENANT_ID=your-tenant-id-here
>>"%FRONT_ENV%" echo VITE_AAD_CLIENT_ID=your-client-id-here
>>"%FRONT_ENV%" echo VITE_AAD_SCOPES=openid profile email
>>"%FRONT_ENV%" echo VITE_AAD_AUTHORITY=
echo [config] Done.

:: Start Backend (Flask)
echo [1/2] Starting Flask backend server...
cd backend
start "Flask Backend" cmd /k "venv\Scripts\python.exe -m flask run --host=0.0.0.0 --port=5000"
cd ..

:: Start Frontend (Vite React)
echo [2/2] Starting React frontend server...
cd frontend
start "React Frontend" cmd /k "npx vite --host 0.0.0.0 --port 5173"
cd ..

echo.
echo ==========================================
echo System started (press Enter here to stop both)
echo Backend : http://%IP%:5000
echo Frontend: http://%IP%:5173
echo Tunnel  : (manual) run cloudflared in another window if needed
echo ==========================================
pause >nul

:: Stop servers
echo.
echo Stopping servers...
taskkill /IM python.exe /F >nul 2>&1
taskkill /IM node.exe /F >nul 2>&1
echo Done.
timeout /t 2 >nul
exit
