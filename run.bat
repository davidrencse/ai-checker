@echo off
setlocal
cd /d "%~dp0"
title Trace - AI Text Checker

where node >nul 2>nul
if errorlevel 1 (
    echo Node.js is required. Install Node.js from https://nodejs.org and try again.
    pause
    exit /b 1
)

where npm >nul 2>nul
if errorlevel 1 (
    echo npm was not found. Reinstall Node.js with npm included and try again.
    pause
    exit /b 1
)

if not exist "node_modules\electron\package.json" (
    echo Installing dependencies...
    call npm install --no-audit --no-fund
    if errorlevel 1 (
        echo Dependency installation failed. Check your connection and try again.
        pause
        exit /b 1
    )
)

echo Starting Trace. Close this window to stop the app.
call npm run app
if errorlevel 1 (
    echo Trace stopped with an error. Review the message above.
    pause
    exit /b 1
)
endlocal
