<#
  建立「可攜版」資料夾：把小工具＋Node.js＋套件包成一包，複製到隨身碟就能在
  沒有安裝 Node.js 的電腦（例如公務電腦）直接雙擊執行。

  在**自己這台有網路的電腦**執行一次即可，之後只要把產出的資料夾整個複製走。
  瀏覽器沿用該台電腦已安裝的 Chrome 或 Edge，不隨身攜帶。

  用法：雙擊「捷徑\不常用\建立可攜版.bat」，或
        powershell -ExecutionPolicy Bypass -File scripts\make-portable.ps1
#>
param(
  # 產出位置；預設放在專案資料夾旁的「可攜版」（已在 .gitignore 內）
  [string]$Destination = '',
  # 要打包的 Node.js 主版本（LTS）
  [string]$NodeMajor = '22'
)

$ErrorActionPreference = 'Stop'
# 下載大檔時關掉進度條，否則 Invoke-WebRequest 會慢上好幾倍
$ProgressPreference = 'SilentlyContinue'

$projectRoot = Split-Path -Parent $PSScriptRoot
if ([string]::IsNullOrWhiteSpace($Destination)) {
  $Destination = Join-Path $projectRoot '可攜版'
}
# 使用者打開看到的那一層：四個分類資料夾＋說明.txt（v1.69.0 起）
$bundleRoot = Join-Path $Destination 'EMS工具'
# 程式檔、Node.js、.env、out/ 都收在這裡。名稱會寫進 .bat，只能用 ASCII；
# 改名時 tools/ems-report/config.mjs 的 PORTABLE_PROGRAM_FOLDER 要一起改。
$programFolder = 'program'
$toolRoot = Join-Path $bundleRoot $programFolder
$nodeDir = Join-Path $toolRoot 'node'

# 捷徑的分類（資料夾名稱）。報表的產出位置由 config.mjs 的 PORTABLE_CATEGORY 對應，兩邊要一致。
$categories = @('解鎖', '報表', 'STEMI篩檢', '檢查與設定')

# ★ 使用者指定「不要放進可攜版」的功能。這是正式紀錄，不是待辦：
#   New-Launcher 遇到這裡列的指令會讓打包失敗，避免以後又加回去。
#   只有使用者明確說要放回來時，才可以刪掉對應那一行（規格書 0.6 的表也要改）。
$excludedFeatures = @(
  @{ Command = 'unlock-online'; Name = '線上解鎖工單'; DecidedOn = '2026-12-28' }
  @{ Command = 'run'; Name = '救護預警統計'; DecidedOn = '2026-12-28' }
  @{ Command = 'open-cases'; Name = '未結案案件統整'; DecidedOn = '2026-12-28' }
)

<#
  .SYNOPSIS
    產生一支可攜版專用的啟動捷徑（.bat）。

  .DESCRIPTION
    內容一律維持純 ASCII：主控台是 DBCS 代碼頁（cp950），UTF-8 的中文位元組會被
    當成 Big5 前導位元組把後面的字元連同換行一起吃掉，導致 if 區塊被切碎。
    因此這裡寫完會先斷言沒有非 ASCII 字元，寧可打包失敗也不要交出一支會亂掉的批次檔。
#>
function New-Launcher {
  param(
    # 放在哪個分類資料夾（$categories 其中之一）
    [Parameter(Mandatory = $true)][string]$Category,
    [Parameter(Mandatory = $true)][string]$FileName,
    # 視窗標題（顯示在工作列，純 ASCII）
    [Parameter(Mandatory = $true)][string]$Title,
    # 開頭方框內要印的說明，空字串代表空一行（故須明確允許空字串）
    [Parameter(Mandatory = $true)][AllowEmptyString()][string[]]$Notice,
    # 接在 index.mjs 後面的指令與參數
    [Parameter(Mandatory = $true)][string]$Command,
    # 執行前先問月份（直接按 Enter＝上個月），月度報表用
    [switch]$AskMonth
  )

  $commandName = ($Command -split ' ')[0]
  $excluded = $excludedFeatures | Where-Object { $_.Command -eq $commandName }
  if ($null -ne $excluded) {
    throw "「$($excluded.Name)」是使用者 $($excluded.DecidedOn) 指定不放進可攜版的功能，不可產生捷徑 $FileName（見腳本開頭的 excludedFeatures）"
  }
  if ($categories -notcontains $Category) { throw "捷徑 $FileName 的分類「$Category」不在清單裡" }

  $monthPrompt = ''
  $monthArgument = ''
  if ($AskMonth) {
    $monthPrompt = @"
set "MONTH_ARG="
set "EMS_MONTH="
set /p "EMS_MONTH=Month, format 2026-08 (just press Enter for last month): "
if defined EMS_MONTH set "MONTH_ARG=--month=%EMS_MONTH%"
echo.

"@
    $monthArgument = ' %MONTH_ARG%'
  }

  $noticeBlock = ($Notice | ForEach-Object {
    if ([string]::IsNullOrEmpty($_)) { 'echo.' } else { "echo   $_" }
  }) -join "`r`n"

  $content = @"
@echo off
title $Title
if not exist "%~dp0..\$programFolder\index.mjs" (
  echo [ERROR] The "$programFolder" folder is missing.
  echo         Copy the WHOLE tool folder, not only this one.
  pause
  exit /b 1
)
cd /d "%~dp0..\$programFolder"

rem Also trust the certificates installed on this PC. Office networks that
rem inspect HTTPS traffic need this, or every cloud connection fails.
set "NODE_USE_SYSTEM_CA=1"

set "NODE_EXE=%~dp0..\$programFolder\node\node.exe"
if not exist "%NODE_EXE%" (
  set "NODE_EXE=node"
  echo [WARN] The bundled Node.js is missing from this folder.
  echo        Falling back to the Node.js installed on this PC,
  echo        which may be an old one. If the copy was
  echo        incomplete, copy the whole folder again.
  echo.
)

echo.
echo ============================================
$noticeBlock
echo ============================================
echo.

$monthPrompt"%NODE_EXE%" index.mjs $Command$monthArgument %*

echo.
echo Press any key to close this window.
pause >nul
"@

  if ($content -cmatch '[^\x00-\x7F]') {
    throw "啟動捷徑 $FileName 含非 ASCII 字元，主控台會解碼錯亂，請改寫說明文字"
  }
  Write-BatchFile -Path (Join-Path (Join-Path $bundleRoot $Category) $FileName) -Content $content
}

<#
  .SYNOPSIS
    把批次檔以 ASCII ＋ CRLF 寫出。

  .DESCRIPTION
    換行一定要是 CRLF：這支 .ps1 若哪天被存成 LF，here-string 的內容就會跟著變成 LF，
    而 cmd.exe 對只有 LF 的批次檔行為並不可靠（區塊與標籤會解析錯）。
    在寫檔這一步統一正規化，就不必依賴腳本自己是什麼換行。
#>
function Write-BatchFile {
  param(
    [Parameter(Mandatory = $true)][string]$Path,
    [Parameter(Mandatory = $true)][string]$Content
  )
  $normalized = ($Content -replace "`r`n", "`n") -replace "`n", "`r`n"
  [System.IO.File]::WriteAllText($Path, "$normalized`r`n", [System.Text.Encoding]::ASCII)
}

<#
  .SYNOPSIS
    把 v1.69.0 以前「全部平放」的可攜版整理成分資料夾的擺法。

  .DESCRIPTION
    填好的 .env、登入狀態、進度檔與已產出的報表都用搬的，不會重來；
    其餘（程式檔、舊捷徑）會重新產生，直接刪掉。新位置已經有同名的就不動，只提醒。
#>
function Move-FlatLayout {
  if (-not (Test-Path (Join-Path $bundleRoot 'index.mjs'))) { return }
  Write-Host '      舊的可攜版是平放的，整理成分資料夾'
  New-Item -ItemType Directory -Force -Path $toolRoot | Out-Null

  $moves = [ordered]@{
    'node' = $programFolder; 'node_modules' = $programFolder; 'out' = $programFolder
    '.auth' = $programFolder; '.env' = $programFolder
    '月度報表' = '報表'; '二級以上因交通事故救護案件' = '報表'; '未結案案件統整' = '報表'
    '心電圖STEMI篩檢' = 'STEMI篩檢'
  }
  foreach ($name in $moves.Keys) {
    $from = Join-Path $bundleRoot $name
    $toFolder = Join-Path $bundleRoot $moves[$name]
    if (-not (Test-Path $from)) { continue }
    if (Test-Path (Join-Path $toFolder $name)) {
      Write-Warning "$name 新舊位置都有，舊的留在原處沒有搬：$from"
      continue
    }
    New-Item -ItemType Directory -Force -Path $toFolder | Out-Null
    Move-Item -Path $from -Destination $toFolder
  }

  Get-ChildItem -Path $bundleRoot -File |
    Where-Object { $_.Extension -in @('.mjs', '.bat') } |
    Remove-Item -Force
  foreach ($name in @('package.json', 'package-lock.json', 'README.md', '.env.example', '月度報表怎麼跑.md', '篩選說明')) {
    $path = Join-Path $bundleRoot $name
    if (Test-Path $path) { Remove-Item -Path $path -Recurse -Force }
  }
}

<#
  .SYNOPSIS
    準備可攜版自己的 .env。

  .DESCRIPTION
    **帳密一律留白**，由使用者在目標電腦上自己填——隨身碟遺失時被拿走的只有程式碼。
    只有 Firebase 的專案設定（VITE_FIREBASE_*）會從專案根目錄的 .env 帶過來：
    那不是機密（網頁前端本來就把它公開打包進 JS），但線上解鎖工單少了它連不上雲端。

    已經存在就不覆寫——目標電腦上那份可能已經填好帳密了。
#>
function Initialize-PortableEnv {
  $envPath = Join-Path $toolRoot '.env'
  if (Test-Path $envPath) {
    Write-Host '      .env 已存在，保留不覆寫（裡面可能已經填好帳密）'
    # 舊版打包的 .env 沒有這個鍵：只在檔尾補一行空的，其餘一個字都不動。
    if (-not (Select-String -Path $envPath -Pattern '^\s*EMS_EKG_ADJUST_SHEET_URL\s*=' -Quiet)) {
      [System.IO.File]::AppendAllText($envPath, "`r`n# 心電圖申訴試算表的網址（月度報表用）`r`nEMS_EKG_ADJUST_SHEET_URL=`r`n", (New-Object System.Text.UTF8Encoding($false)))
      Write-Host '      .env 補上新的空白欄位 EMS_EKG_ADJUST_SHEET_URL'
    }
    return
  }

  $firebaseKeys = @(
    'VITE_FIREBASE_API_KEY',
    'VITE_FIREBASE_AUTH_DOMAIN',
    'VITE_FIREBASE_PROJECT_ID',
    'VITE_FIREBASE_APP_ID'
  )
  $values = @{}
  $rootEnv = Join-Path $projectRoot '.env'
  if (Test-Path $rootEnv) {
    foreach ($line in (Get-Content -Path $rootEnv -Encoding UTF8)) {
      $pair = $line -split '=', 2
      if ($pair.Count -eq 2) {
        $key = $pair[0].Trim()
        if ($firebaseKeys -contains $key) { $values[$key] = $pair[1].Trim() }
      }
    }
  }

  $missing = $firebaseKeys | Where-Object { [string]::IsNullOrWhiteSpace($values[$_]) }
  if ($missing.Count -gt 0) {
    Write-Warning ("專案根目錄的 .env 讀不到 {0}。" -f ($missing -join '、'))
    Write-Warning '可攜版的「線上解鎖工單」會因此連不上雲端（手動貼 TEMSIS 的解鎖不受影響）。'
    Write-Warning ' → 到 Firebase 主控台「專案設定 → 你的應用程式」抄設定碼，補進可攜版的 .env。'
  }

  $firebaseLines = ($firebaseKeys | ForEach-Object { '{0}={1}' -f $_, $values[$_] }) -join "`r`n"
  $envText = @"
# 可攜版的設定檔。填完存檔即可，這個檔案不會被打包程式覆寫。
#
# ── 救護系統（emsdt.tyfd.gov.tw）的帳密 ────────────────────────
# 選填。不填就在瀏覽器開起來之後自己打；驗證碼一律要本人輸入。
EMS_USERNAME=
EMS_PASSWORD=

# ── 網頁系統（ems-system-su1220.web.app）的帳密 ────────────────
# 「線上解鎖工單」要靠這組去拿工單、回寫結果，不填就跑不動。
# 這**不是**上面救護系統的那組，也不是你按「Google 登入」用的 Google 密碼。
# 請另開一組專門給程式用的帳號（步驟見 tools/ems-report/.env.example）。
EMS_WEB_EMAIL=
EMS_WEB_PASSWORD=

# ── Firebase 專案設定（打包時自動帶入，不必動）────────────────
# 這幾個值不是機密：網頁前端本來就公開帶著它們。
$firebaseLines

# ── 試算表網址（月度報表、救護預警統計用）──────────────────────
# ⚠ 留白也跑得動，但**不會套用增減與申訴**，數字會跟原本那台電腦不一樣。
# 第一個是預警的增減試算表，最後一個是心電圖申訴表。
EMS_ADJUST_SHEET_URL=
EMS_ADJUST_SHEET_GID=
EMS_EKG_ADJUST_SHEET_URL=
"@

  # 不能有 BOM：Node 的 loadEnvFile 會把 BOM 併進第一個鍵名。
  [System.IO.File]::WriteAllText($envPath, $envText, (New-Object System.Text.UTF8Encoding($false)))
}

Write-Host ''
Write-Host '=== 建立可攜版 ===' -ForegroundColor Cyan
Write-Host "產出位置：$bundleRoot"

# --- 1. 複製工具程式（只複製 *.mjs 與 README，因此 out/、.env、.auth/ 都不會被帶出去，
#        個案資料、帳密與登入狀態都留在原本這台電腦）---
Write-Host ''
Write-Host '[1/5] 複製工具程式'
Move-FlatLayout
New-Item -ItemType Directory -Force -Path $toolRoot | Out-Null
$sourceDir = Join-Path $projectRoot 'tools\ems-report'
Copy-Item -Path (Join-Path $sourceDir '*.mjs') -Destination $toolRoot -Force
foreach ($doc in @('README.md', '.env.example', '月度報表怎麼跑.md')) {
  $docPath = Join-Path $sourceDir $doc
  if (Test-Path $docPath) { Copy-Item -Path $docPath -Destination $toolRoot -Force }
}
# 篩選說明的原始檔（月報表會把它印成 PDF 放進「可發給分隊」，少了這個資料夾就只會警告、不會有說明）
$guideDir = Join-Path $sourceDir '篩選說明'
if (Test-Path $guideDir) { Copy-Item -Path $guideDir -Destination $toolRoot -Recurse -Force }

# 註：第 8 章的「來文格式」版面已經記在 config.mjs 的 layout 裡（使用者 2026-09-01 決定），
# 不需要把範本檔一起帶出去，少一個會被移走或改壞的相依。
Write-Host '      完成（未複製 .env、out/ 與 .auth/，帳密、個案資料與登入狀態不會被帶出去）'

# --- 2. 寫一份只列必要套件的 package.json ---
Write-Host ''
Write-Host '[2/5] 準備套件清單'
$rootPackage = Get-Content (Join-Path $projectRoot 'package.json') -Raw | ConvertFrom-Json
# firebase 是「線上解鎖工單」用的（拿工單、回寫結果），少了它 unlock-online／unlock-watch 會直接掛掉。
# tesseract.js 是心電圖「案件影音」照片辨識用的（見 TOOLS_SPEC 3.4.2）。
# 少了它不會掛掉，但所有照片都會變成「要你自己點開看」——
# 那是**靜悄悄地少做一件事**，可攜版的人不會知道自己少了什麼功能。
$needed = @('playwright-core', 'pdfjs-dist', 'exceljs', 'xlsx', 'firebase', 'tesseract.js')
$dependencyLines = foreach ($name in $needed) {
  $version = $rootPackage.devDependencies.$name
  if ($null -eq $version) { $version = $rootPackage.dependencies.$name }
  if ($null -eq $version) { throw "主專案的 package.json 裡找不到套件 $name" }
  '    "{0}": "{1}"' -f $name, $version
}
$packageJson = @"
{
  "name": "ems-tool-portable",
  "private": true,
  "type": "module",
  "dependencies": {
$($dependencyLines -join ",`n")
  }
}
"@
Set-Content -Path (Join-Path $toolRoot 'package.json') -Value $packageJson -Encoding utf8
Write-Host "      $($needed -join '、')"

# --- 3. 下載可攜版 Node.js ---
Write-Host ''
Write-Host '[3/5] 下載 Node.js（約 30MB，第一次比較久）'
if (Test-Path (Join-Path $nodeDir 'node.exe')) {
  Write-Host '      已經有了，略過下載'
} else {
  $releases = Invoke-RestMethod -Uri 'https://nodejs.org/dist/index.json'
  $release = $releases | Where-Object { $_.version -like "v$NodeMajor.*" } | Select-Object -First 1
  if ($null -eq $release) { throw "找不到 Node.js v$NodeMajor 的版本資訊" }
  $zipName = "node-$($release.version)-win-x64"
  $zipUrl = "https://nodejs.org/dist/$($release.version)/$zipName.zip"
  $tempZip = Join-Path $env:TEMP "$zipName.zip"
  $tempDir = Join-Path $env:TEMP "ems-portable-node"

  Write-Host "      版本：$($release.version)"
  Invoke-WebRequest -Uri $zipUrl -OutFile $tempZip
  if (Test-Path $tempDir) { Remove-Item -Recurse -Force $tempDir }
  Expand-Archive -Path $tempZip -DestinationPath $tempDir -Force
  New-Item -ItemType Directory -Force -Path $nodeDir | Out-Null
  Copy-Item -Path (Join-Path $tempDir "$zipName\*") -Destination $nodeDir -Recurse -Force
  Remove-Item -Recurse -Force $tempDir
  Remove-Item -Force $tempZip
  Write-Host '      完成'
}

# --- 4. 用可攜版 Node 安裝套件（裝進可攜資料夾內，不動到系統）---
Write-Host ''
Write-Host '[4/5] 安裝套件'
$env:PATH = "$nodeDir;$env:PATH"
Push-Location $toolRoot
try {
  & (Join-Path $nodeDir 'npm.cmd') install --no-audit --no-fund
  if ($LASTEXITCODE -ne 0) { throw "npm install 失敗（結束代碼 $LASTEXITCODE）" }

  # 照片辨識的語言資料先放進去：公家網路不一定連得到下載網站，
  # 連不到時照片會全部變成「要你自己點開看」。
  Write-Host '      準備照片辨識的語言資料'
  & (Join-Path $nodeDir 'node.exe') --input-type=module -e "import { prepareOcrLanguage } from './ekgOcr.mjs'; process.exit(await prepareOcrLanguage() ? 0 : 1);"
  if ($LASTEXITCODE -ne 0) {
    Write-Warning '照片辨識的語言資料沒有下載成功，目標電腦第一次用到時會再自行下載。'
  }
} finally {
  Pop-Location
}

# --- 5. 產生啟動捷徑與設定檔 ---
Write-Host ''
Write-Host '[5/5] 產生啟動捷徑與設定檔'

# 捷徑每次全部重新產生：先清掉分類資料夾裡舊的 .bat，拿掉的功能才不會殘留（報表等產出不動）。
foreach ($category in $categories) {
  $categoryDir = Join-Path $bundleRoot $category
  New-Item -ItemType Directory -Force -Path $categoryDir | Out-Null
  Get-ChildItem -Path $categoryDir -Filter '*.bat' -File | Remove-Item -Force
}

New-Launcher -Category '解鎖' -FileName '線上解鎖工單-自動監看.bat' `
  -Title 'Unlock Queue Watcher (LIVE - STAYS OPEN)' `
  -Command 'unlock-watch --execute' `
  -Notice @(
    'Unlock Queue Watcher - LIVE MODE',
    '----------------------------------------',
    '****  THIS REALLY CHANGES THE SYSTEM  ****',
    '',
    'Stays open and watches the web page. New',
    'requests are handled within ~20 seconds.',
    '',
    '1. A browser opens - type the CAPTCHA and',
    '   sign in. You only do this ONCE.',
    '2. Leave this window open. The tool keeps',
    '   the sign-in alive by itself.',
    '3. If the server drops the session it stops',
    '   and asks you to sign in again. The',
    '   CAPTCHA is never solved for you.',
    '',
    'ONE PC AT A TIME: close the watcher on the',
    'other PC first. Two watchers would both',
    'take the same request.',
    '',
    'To stop: close this window, or Ctrl+C.'
  )

New-Launcher -Category '解鎖' -FileName '線上解鎖工單-監看試跑.bat' `
  -Title 'Unlock Queue Watcher (DRY RUN - STAYS OPEN)' `
  -Command 'unlock-watch' `
  -Notice @(
    'Unlock Queue Watcher - DRY RUN',
    '----------------------------------------',
    'Signs in, keeps the sign-in alive, and',
    'shows what it WOULD do. It never unlocks',
    'anything. (A request for a month that is',
    'already locked is still marked "locked" on',
    'the web page, same as the real one.)',
    '',
    'Run this FIRST on a new PC: it proves the',
    'sign-in, the heartbeat and the network all',
    'work, without unlocking any record.',
    '',
    'Leave it running to see how long the',
    'sign-in survives on this PC.'
  )

New-Launcher -Category '解鎖' -FileName '解鎖救護紀錄表.bat' `
  -Title 'Unlock Ambulance Records (DRY RUN)' `
  -Command 'unlock' `
  -Notice @(
    'Unlock Ambulance Records (DRY RUN)',
    '----------------------------------------',
    '1. Paste TEMSIS numbers, one per line.',
    '   (right-click in this window = paste)',
    '2. Press Enter on an empty line to start.',
    '3. A browser opens - type the CAPTCHA',
    '   and sign in. The rest is automatic.',
    '',
    'This version ONLY reports which record',
    'would be unlocked. It never clicks it.'
  )

New-Launcher -Category '解鎖' -FileName '正式解鎖救護紀錄表.bat' `
  -Title 'Unlock Ambulance Records (LIVE)' `
  -Command 'unlock --execute' `
  -Notice @(
    'Unlock Ambulance Records - LIVE MODE',
    '----------------------------------------',
    '****  THIS REALLY CHANGES THE SYSTEM  ****',
    '',
    '1. Paste TEMSIS numbers, one per line.',
    '   (right-click in this window = paste)',
    '2. Press Enter on an empty line to start.',
    '3. A browser opens - type the CAPTCHA',
    '   and sign in. The rest is automatic.',
    '',
    'Nothing happens until you paste something,',
    'so opening this by mistake is harmless.',
    'The list of records actually unlocked is',
    'printed at the end.'
  )

New-Launcher -Category '報表' -FileName '二級以上因交通事故救護案件.bat' `
  -Title 'Traffic Critical Cases - Official Form' `
  -Command 'traffic' `
  -Notice @(
    'Traffic Cases, Triage Level 1 and 2',
    '----------------------------------------',
    'Last month, closed cases, injured by',
    'traffic accident, in-hospital triage',
    'level 1 and level 2 - filled into the',
    'official form template.',
    '',
    'A browser opens - type the CAPTCHA and',
    'sign in. Takes about half a minute.',
    '',
    'Result: its own folder next to this file',
    '(same name). It contains names and IDs.'
  )

New-Launcher -Category '報表' -FileName '月度報表輸出.bat' `
  -Title 'EMS Monthly Reports' `
  -Command 'monthly' -AskMonth `
  -Notice @(
    'Monthly Reports',
    '----------------------------------------',
    '1. Prehospital Alert Ratio',
    '2. 12-Lead ECG Prehospital Transmission',
    '',
    'A browser opens - type the CAPTCHA and',
    'sign in. Report 2 checks every case and',
    'can run for HOURS. Run it again for the',
    'same month to continue where it stopped.',
    '',
    'Fill in the two Google Sheet links in the',
    '.env file first, or the numbers will be',
    'made WITHOUT those corrections.',
    '',
    'Result: the monthly-report folder next to',
    'this file, one sub-folder per month.'
  )

New-Launcher -Category 'STEMI篩檢' -FileName 'STEMI篩檢-試跑5件.bat' `
  -Title 'EMS ECG STEMI Screening (first 5 cases)' `
  -Command 'stemi --limit=5' `
  -Notice @(
    'ECG STEMI Screening - FIRST 5 CASES',
    '----------------------------------------',
    'Run this one FIRST on a new PC. Type the',
    'start and end month, e.g. 114/11.',
    'A browser opens - type the CAPTCHA and',
    'sign in. The rest is automatic.',
    '',
    'READ ONLY. Not a complete result.'
  )

New-Launcher -Category 'STEMI篩檢' -FileName 'STEMI篩檢.bat' `
  -Title 'EMS ECG STEMI Screening (read only)' `
  -Command 'stemi' `
  -Notice @(
    'ECG STEMI Screening',
    '----------------------------------------',
    'Type the start and end month, e.g. 114/11',
    'and 115/11. A browser opens - type the',
    'CAPTCHA and sign in.',
    '',
    'READ ONLY. A long period takes MANY HOURS;',
    'run it again with the SAME period to',
    'continue where it stopped.',
    '',
    'Result: its own folder next to this file.'
  )

New-Launcher -Category 'STEMI篩檢' -FileName 'STEMI篩檢-只看傳輸紀錄.bat' `
  -Title 'EMS ECG STEMI Screening (AI columns only)' `
  -Command 'stemi --ai-only' `
  -Notice @(
    'ECG STEMI Screening - AI COLUMNS ONLY',
    '----------------------------------------',
    'Reads only the transmission record, not',
    'the uploaded ECG files. Much faster.',
    'Type the start and end month, e.g. 114/11',
    'and 115/11.',
    '',
    'READ ONLY. A long period takes MANY HOURS;',
    'run it again with the SAME period to',
    'continue where it stopped.',
    '',
    'Result: its own folder next to this file.'
  )

New-Launcher -Category 'STEMI篩檢' -FileName 'STEMI篩檢-指定案件驗證.bat' `
  -Title 'EMS ECG STEMI Screening (check cases)' `
  -Command 'stemi --check' `
  -Notice @(
    'ECG STEMI Screening - SPECIFIC CASES',
    '----------------------------------------',
    'Paste TEMSIS numbers, one per line',
    '(right-click in this window = paste),',
    'then press Enter on an empty line.',
    '',
    'READ ONLY. The result is printed here.',
    'No report file is written.'
  )

New-Launcher -Category '檢查與設定' -FileName '檢查增減試算表.bat' `
  -Title 'Check Adjustment Google Sheet' `
  -Command 'check-sheet' `
  -Notice @(
    'Check the adjustment Google Sheet',
    '----------------------------------------',
    'Tells you whether this PC can read the',
    'sheet set as EMS_ADJUST_SHEET_URL in .env.',
    'No sign-in. Never prints the contents.'
  )

New-Launcher -Category '檢查與設定' -FileName '檢查心電圖申訴表.bat' `
  -Title 'Check ECG Appeal Google Sheet' `
  -Command 'check-ekg-sheet' `
  -Notice @(
    'Check the ECG appeal Google Sheet',
    '----------------------------------------',
    'Tells you whether this PC can read the',
    'sheet set as EMS_EKG_ADJUST_SHEET_URL in',
    '.env. No sign-in. Never prints contents.'
  )

$settingsLauncher = @"
@echo off
cd /d "%~dp0..\$programFolder"
title Portable EMS Tool - Accounts

echo.
echo ============================================
echo   Account settings
echo   ----------------------------------------
echo   Notepad opens the .env file. Fill in the
echo   accounts, save, and close Notepad.
echo   The CAPTCHA is always typed by you.
echo ============================================
echo.

notepad .env
"@
Write-BatchFile -Path (Join-Path (Join-Path $bundleRoot '檢查與設定') '設定登入帳密.bat') -Content $settingsLauncher

Initialize-PortableEnv

$guideText = @'
EMS 工具（可攜版）

解鎖
  解鎖救護紀錄表            試跑：貼編號，只找出是哪一張，不會解鎖
  正式解鎖救護紀錄表        貼編號，真的解鎖
  線上解鎖工單-監看試跑     一直開著，測登入和連線，不會解鎖
  線上解鎖工單-自動監看     一直開著，網頁有新申請就真的解鎖（同一時間只能有一台電腦開）

報表
  月度報表輸出              到院前預警比率＋12 導程心電圖傳輸率（要跑好幾個小時，可中斷續跑）
  二級以上因交通事故救護案件  上個月的來文格式

STEMI篩檢
  第一次先跑「試跑5件」

檢查與設定
  檢查增減試算表、檢查心電圖申訴表、設定登入帳密

報表做好之後，會在該分類裡多一個同名的資料夾。
program 是程式檔，不要改名、不要刪。要複製就整個「EMS工具」一起複製。
帳密是明碼存在 program\.env，報表含病患資料：公用電腦用完請把整個資料夾刪掉。
'@
[System.IO.File]::WriteAllText((Join-Path $bundleRoot '說明.txt'), (($guideText -replace "`r`n", "`n") -replace "`n", "`r`n"), (New-Object System.Text.UTF8Encoding($true)))

$size = (Get-ChildItem -Path $bundleRoot -Recurse -File | Measure-Object -Property Length -Sum).Sum
Write-Host ''
Write-Host '=== 完成 ===' -ForegroundColor Green
Write-Host ("資料夾：{0}（約 {1:N0} MB）" -f $bundleRoot, ($size / 1MB))
Write-Host '把「EMS工具」整個資料夾複製到目標電腦，那台不需要安裝 Node.js。'
Write-Host '第一次先雙擊「檢查與設定\設定登入帳密.bat」把帳密填好，之後雙擊要用的那一支即可。'
Write-Host '（該電腦仍需有 Chrome 或 Edge，一般電腦都有。）'
Write-Host ''
