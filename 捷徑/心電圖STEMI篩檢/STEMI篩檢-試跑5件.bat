@echo off
cd /d "%~dp0..\.."
title EMS ECG STEMI Screening - Trial Run (5 cases)

rem NOTE: keep this file pure ASCII. The console runs in a DBCS code page,
rem where non-ASCII bytes swallow the following characters and break parsing.
rem
rem READ ONLY: this never changes anything in the ambulance system.
rem The trial report is written into this same folder (2026-12-17).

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
echo   ECG STEMI Screening - TRIAL RUN (5 cases)
echo   ----------------------------------------------
echo   Screens only 5 cases, so you can see which
echo   words the two AI columns actually contain
echo   before running a long period (many hours).
echo.
echo   1. Type the start month and the end month,
echo      e.g. 114/11 and 115/11, or 2025-11.
echo   2. A Chrome window opens. Type the CAPTCHA
echo      and sign in. The rest is automatic.
echo.
echo   The report file name ends with -TRIAL (in
echo   Chinese). It is NOT a real result - only
echo   5 cases were screened. Open the AI words
echo   sheet in it to check the words read.
echo.
echo   Result: THIS folder.
echo.
echo   KEEP THIS WINDOW OPEN until it finishes.
echo ==================================================
echo.

call npm run tool:ems -- stemi --limit=5 %*

echo.
start "" "%~dp0."
echo Press any key to close this window.
pause >nul
