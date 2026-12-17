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

if not exist ".env" (
    copy /y ".env.example" ".env" >nul
    echo Add your Pangram API key to the .env file, then run this launcher again.
    notepad ".env"
    pause
    exit /b 1
)

if not exist "node_modules\vite\package.json" (
    echo Installing dependencies...
    call npm install --no-audit --no-fund
    if errorlevel 1 (
        echo Dependency installation failed. Check your connection and try again.
        pause
        exit /b 1
    )
)

rem Use a predictable local URL for both the server and browser launcher.
set "PORT=3000"
echo Starting Trace at http://localhost:3000
echo Keep this window open while using the app. Press Ctrl+C to stop.

rem Open the browser only after the server responds; stop waiting after 60 seconds.
start "" /b powershell.exe -NoProfile -WindowStyle Hidden -Command "$deadline = (Get-Date).AddSeconds(60); while ((Get-Date) -lt $deadline) { try { $response = Invoke-WebRequest -UseBasicParsing -Uri 'http://localhost:3000/' -TimeoutSec 2; if ($response.StatusCode -eq 200) { Start-Process 'http://localhost:3000/'; break } } catch {}; Start-Sleep -Milliseconds 500 }"

call npm run dev
if errorlevel 1 (
    echo Trace stopped with an error. Review the message above.
    pause
    exit /b 1
)
endlocal
