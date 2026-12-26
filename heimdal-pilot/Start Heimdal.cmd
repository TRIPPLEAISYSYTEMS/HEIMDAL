@echo off
title Heimdal Pilot
echo ============================================
echo   Heimdal Pilot - Windows PC Companion
echo   Wake word: "Hey Heimdal"
echo   Emergency Stop: Ctrl+Alt+Shift+S
echo ============================================
echo.
if "%HEIMDAL_SERVER_URL%"=="" set HEIMDAL_SERVER_URL=http://localhost:3000
where uv >nul 2>nul
if %ERRORLEVEL% EQU 0 (
    uv run python -m heimdal_pilot.daemon --server "%HEIMDAL_SERVER_URL%" %*
) else (
    python -m heimdal_pilot.daemon --server "%HEIMDAL_SERVER_URL%" %*
)
pause
