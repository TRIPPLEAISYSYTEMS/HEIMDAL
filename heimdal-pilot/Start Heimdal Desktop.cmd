@echo off
title Heimdal Desktop
echo ============================================
echo   Heimdal Desktop - Native Windows App
echo   Unified Workspace + Particle Orb + PC Pilot
echo ============================================
echo.
if "%HEIMDAL_SERVER_URL%"=="" set HEIMDAL_SERVER_URL=http://localhost:3000
if "%HEIMDAL_APP_URL%"=="" set HEIMDAL_APP_URL=%HEIMDAL_SERVER_URL%
where uv >nul 2>nul
if %ERRORLEVEL% EQU 0 (
    uv run python -m heimdal_pilot.desktop_app --url "%HEIMDAL_APP_URL%" --server "%HEIMDAL_SERVER_URL%" %*
) else (
    python -m heimdal_pilot.desktop_app --url "%HEIMDAL_APP_URL%" --server "%HEIMDAL_SERVER_URL%" %*
)
if %ERRORLEVEL% NEQ 0 pause
