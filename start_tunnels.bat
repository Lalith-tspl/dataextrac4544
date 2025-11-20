@echo off
echo Checking for cloudflared.exe...

if not exist "cloudflared.exe" (
    echo.
    echo [ERROR] cloudflared.exe not found in this directory!
    echo.
    echo Please download it from:
    echo https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe
    echo.
    echo 1. Download the file.
    echo 2. Rename it to "cloudflared.exe".
    echo 3. Place it in this folder: %CD%
    echo 4. Run this script again.
    echo.
    pause
    exit /b
)

echo Starting tunnels...
start "Backend Tunnel (8000)" cmd /k "cloudflared.exe tunnel --url http://localhost:8000"
start "Frontend Tunnel (3000)" cmd /k "cloudflared.exe tunnel --url http://localhost:3000"

echo.
echo Tunnels started in new windows!
echo Look for the "trycloudflare.com" links in those windows.
echo.
pause
