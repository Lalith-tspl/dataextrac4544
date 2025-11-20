@echo off
echo ========================================
echo Starting BioDocs AI with Cloudflare Tunnels
echo ========================================
echo.

REM Start backend
echo [1/4] Starting Backend Server...
start "Backend Server" cmd /k "cd /d %~dp0 && python -m uvicorn src.fastapi_ocr_processor:app --reload --host 0.0.0.0 --port 8000"

REM Wait for backend to start
timeout /t 5 /nobreak

REM Start backend tunnel
echo [2/4] Starting Backend Tunnel...
start "Backend Tunnel" cmd /k "cloudflared tunnel --url http://localhost:8000"

REM Wait a bit
timeout /t 3 /nobreak

REM Start frontend
echo [3/4] Starting Frontend Server...
start "Frontend Server" cmd /k "cd /d %~dp0frontend && npm start"

REM Wait for frontend to start
timeout /t 10 /nobreak

REM Start frontend tunnel
echo [4/4] Starting Frontend Tunnel...
start "Frontend Tunnel" cmd /k "cloudflared tunnel --url http://localhost:3000"

echo.
echo ========================================
echo All services started!
echo ========================================
echo.
echo Check the terminal windows for:
echo   - Backend Tunnel URL (for API)
echo   - Frontend Tunnel URL (to access app)
echo.
echo IMPORTANT: Copy the Backend Tunnel URL and update:
echo   frontend\.env.local
echo   Set REACT_APP_API_URL=https://your-backend-url.trycloudflare.com/api
echo.
echo Then restart the Frontend Server!
echo ========================================
pause
