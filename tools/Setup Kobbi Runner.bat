@echo off
title Kobbi PC runner setup
set "R=%USERPROFILE%\actions-runner"
if not exist "%R%\.runner" (
  echo The GitHub runner is not configured yet. Do steps 1-4 in "PC runner setup.txt" first.
  pause
  exit /b
)
set "S=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\Kobbi runner.vbs"
> "%S%" echo CreateObject("WScript.Shell").Run """%R%\run.cmd""", 0, False
start "" wscript "%S%"
powercfg /change standby-timeout-ac 0
echo.
echo Done! The runner is running hidden and will start every time you log in.
echo Your PC will no longer sleep while plugged in (screen can still turn off).
pause
