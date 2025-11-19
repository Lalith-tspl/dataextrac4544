@echo off
echo ========================================
echo   BioDocs AI - Restart All Services
echo ========================================
echo.

echo [1/3] Stopping all Python processes...
taskkill /F /IM python.exe 2>nul
if %errorlevel%==0 (
    echo    ✓ Python processes stopped
) else (
    echo    ℹ No Python processes running
)
echo.

echo [2/3] Starting Backend Server...
echo    Starting on http://localhost:8000
start "BioDocs Backend" cmd /k "python -m uvicorn src.fastapi_ocr_processor:app --reload --host 0.0.0.0 --port 8000"
timeout /t 5 /nobreak >nul
echo    ✓ Backend started (check new window for logs)
echo.

echo [3/3] Starting Frontend...
cd frontend
start "BioDocs Frontend" cmd /k "npm start"
cd ..
echo    ✓ Frontend started (check new window)
echo.

echo ========================================
echo   All Services Started!
echo ========================================
echo.
echo Backend:  http://localhost:8000
echo Frontend: http://localhost:3000
echo.
echo Watch the console windows for debug logs:
echo   🔍 = Information
echo   ✅ = Success
echo   ⚠️ = Warning
echo   ❌ = Error
echo.
echo Press any key to exit this window...
pause >nul
