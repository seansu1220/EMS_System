@echo off
cd /d "%~dp0..\.."
title EMS ECG STEMI Screening - AI Column Only (read only)

rem NOTE: keep this file pure ASCII. The console runs in a DBCS code page,
rem where non-ASCII bytes swallow the following characters and break parsing.
rem
rem READ ONLY: this never changes anything in the ambulance system.
rem Counts only the AI result in the transmission record; the uploaded
rem ECG files are NOT opened. The report gets its own file name (2026-12-18).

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
echo   ECG STEMI Screening - AI COLUMN ONLY (READ ONLY)
echo   ----------------------------------------------
echo   Reads only the AI result in the transmission
echo   record. The uploaded ECG files are NOT opened,
echo   so it is MUCH faster (a few seconds per case).
echo.
echo   1. Type the start month and the end month,
echo      e.g. 114/11 and 115/11, or 2025-11.
echo   2. A Chrome window opens at the login page.
echo      Type the CAPTCHA and sign in.
echo   3. The rest is automatic, one month at a time.
echo.
echo   Cases already screened by the full screening
echo   are reused. You can close this window at any
echo   time and run it again with the SAME period.
echo.
echo   Result: THIS folder, in a separate Excel file
echo   whose name ends with an extra suffix (in
echo   Chinese), so the full screening file is kept.
echo.
echo   KEEP THIS WINDOW OPEN until it finishes.
echo ==================================================
echo.

call npm run tool:ems -- stemi --ai-only %*

echo.
start "" "%~dp0."
echo Press any key to close this window.
pause >nul
