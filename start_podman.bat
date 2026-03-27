@echo off
echo Starting NHK Approve System with Podman...

REM Check if podman is installed
where podman >nul 2>nul
if %errorlevel% neq 0 (
    echo Error: Podman is not installed or not in PATH.
    echo Please install Podman Desktop or Podman CLI.
    pause
    exit /b 1
)

REM Check if podman-compose is installed
where podman-compose >nul 2>nul
if %errorlevel% neq 0 (
    echo Warning: podman-compose not found. Trying to use 'podman compose' - requires podman v4.1+ and docker-compose compatibility...
    podman compose up --build -d
) else (
    podman-compose up --build -d
)

if %errorlevel% neq 0 (
    echo Error: Failed to start containers.
    pause
    exit /b 1
)

echo.
echo ========================================================
echo Application started successfully!
echo Access the application at: http://mvsolotion-nhkworkflow.local:8582
echo Or via your local IP: http://^<YOUR_IP^>:8582
echo If the custom domain does not resolve, add it to your hosts file.
echo ========================================================
echo.
pause
