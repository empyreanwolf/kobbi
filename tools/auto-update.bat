@echo off
rem Pulls the latest Kobbi from GitHub every 60s. Running Expo reloads phones automatically.
title Kobbi auto-update
cd /d "%~dp0.."
:loop
for /f %%h in ('git hash-object package.json') do set OLD=%%h
git pull --ff-only -q
for /f %%h in ('git hash-object package.json') do set NEW=%%h
if not "%OLD%"=="%NEW%" call npm install
timeout /t 60 /nobreak >nul
goto loop
