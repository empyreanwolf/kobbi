@echo off
title Kobbi - Expo Go
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  winget install -e --id OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements
  set "PATH=%PATH%;C:\Program Files\nodejs"
)
where git >nul 2>nul
if errorlevel 1 (
  winget install -e --id Git.Git --accept-source-agreements --accept-package-agreements
  set "PATH=%PATH%;C:\Program Files\Git\cmd"
)
if exist kobbi\package.json if not exist kobbi\.git ren kobbi kobbi-old
if not exist kobbi\.git git clone https://github.com/empyreanwolf/kobbi kobbi
cd kobbi
git pull --ff-only -q
if not exist node_modules\@expo\ngrok call npm install
start "Kobbi auto-update" /min cmd /c tools\auto-update.bat
call npx expo start --tunnel ngrok
pause
