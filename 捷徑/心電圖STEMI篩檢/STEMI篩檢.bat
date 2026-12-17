@echo off
cd /d "%~dp0..\.."
title EMS ECG STEMI Screening (read only)

rem NOTE: keep this file pure ASCII. The console runs in a DBCS code page,
rem where non-ASCII bytes swallow the following characters and break parsing.
rem
rem READ ONLY: this never changes anything in the ambulance system.
rem The report is written into this same folder (2026-12-17).

where npm >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js / npm not found.
  echo Please install Node.js from https://nodejs.org then try again.
  echo.
  pause
  exit /b 1
)

if not exist "node_modules\tesseract.js\" (
  echo Installing required packages, please wait a few minutes...
  echo.
  call npm install
  if errorlevel 1 (
    echo.
    echo [ERROR] npm install failed. See messages above.
    pause
    exit /b 1
  )
)

echo.
echo ==================================================
echo   ECG STEMI Screening  (READ ONLY)
echo   ----------------------------------------------
echo   1. Type the start month and the end month,
echo      e.g. 114/11 and 115/11, or 2025-11.
echo      A full date like 115/09/01 also works.
echo   2. A Chrome window opens at the login page.
echo      Type the CAPTCHA and sign in.
echo   3. The rest is automatic, one month at a time.
echo.
echo   A long period takes MANY HOURS. You can close
echo   this window at any time: run it again with the
echo   SAME period and it continues where it stopped.
echo.
echo   Result: THIS folder.
echo   Log:    tools\ems-report\out\last-run.log
echo.
echo   KEEP THIS WINDOW OPEN until it finishes.
echo ==================================================
echo.

call npm run tool:ems -- stemi %*

echo.
start "" "%~dp0."
echo Press any key to close this window.
pause >nul
