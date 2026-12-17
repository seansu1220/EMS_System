@echo off
cd /d "%~dp0..\.."
title EMS ECG STEMI Screening - Check Specific Cases

rem NOTE: keep this file pure ASCII. The console runs in a DBCS code page,
rem where non-ASCII bytes swallow the following characters and break parsing.
rem
rem READ ONLY: this never changes anything in the ambulance system.
rem Checks only the TEMSIS numbers you paste; both the transmission record
rem and the uploaded ECG files are read. No report, no progress (2026-12-17).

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
echo   ECG STEMI Screening - CHECK SPECIFIC CASES
echo   ----------------------------------------------
echo   Use this to see whether the program reads a
echo   case correctly, e.g. one you KNOW is STEMI.
echo.
echo   1. Paste the TEMSIS numbers, one per line.
echo      When done, press Enter again on the empty
echo      line. To paste in this black window, click
echo      the RIGHT mouse button.
echo   2. A Chrome window opens. Type the CAPTCHA
echo      and sign in. The rest is automatic.
echo.
echo   Only these cases are checked. BOTH places are
echo   read: the transmission record (AI columns)
echo   and the uploaded ECG files.
echo.
echo   Result: printed in THIS window.
echo   No report file is written, no progress saved.
echo.
echo   KEEP THIS WINDOW OPEN until it finishes.
echo ==================================================
echo.

call npm run tool:ems -- stemi --check %*

echo.
echo Press any key to close this window.
pause >nul
