@echo off
cd /d "%~dp0..\.."
title EMS Monthly Reports

rem NOTE: keep this file pure ASCII. The console runs in a DBCS code page,
rem where non-ASCII bytes swallow the following characters and break parsing.
rem
rem This shortcut has its own folder (2026-12-02): the reports are written
rem into this same folder, one sub-folder per month, so the shortcut and its
rem results stay together.

rem Check npm availability
where npm >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js / npm not found.
  echo Please install Node.js from https://nodejs.org then try again.
  echo.
  pause
  exit /b 1
)

rem Install packages on first run, or when a new package was added.
rem Check tesseract.js, not playwright-core: tesseract.js is the newest
rem package (photo recognition). On a computer that already ran the older
rem version, playwright-core exists, so npm install would be skipped and
rem photo recognition would silently not work.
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
echo   Monthly Reports
echo   --------------------------------------------
echo   1. Prehospital Alert Ratio
echo   2. 12-Lead ECG Prehospital Transmission Rate
echo.
echo   A Chrome window will open at the login page.
echo   Type the CAPTCHA and sign in. The rest is
echo   automatic.
echo.
echo   THIS TAKES A LONG TIME. Report 2 checks every
echo   case one by one, which can run for hours.
echo   Progress is saved after each case, so you can
echo   close the window and run it again later - it
echo   will continue from where it stopped.
echo.
echo   Result: THIS folder, one sub-folder per month.
echo.
echo   KEEP THIS WINDOW OPEN until it finishes.
echo ==================================================
echo.

set "EMS_MONTH="
set /p "EMS_MONTH=Month to run, format 2026-08 (just press Enter for last month): "
echo.

if "%EMS_MONTH%"=="" (
  echo Running for LAST MONTH ...
  echo.
  call npm run tool:ems -- monthly %*
) else (
  echo Running for %EMS_MONTH% ...
  echo.
  call npm run tool:ems -- monthly --month=%EMS_MONTH% %*
)

echo.
echo ==================================================
echo   Finished. What to do next:
echo.
echo   The folder that just opened is the folder of
echo   this shortcut. Open the sub-folder of the month.
echo   If it has a review list (the summary above
echo   printed its exact file name), fill in the
echo   "your decision" column, save, then run this
echo   shortcut again for the SAME month.
echo ==================================================
echo.
start "" "%~dp0."
echo Press any key to close this window.
pause >nul
