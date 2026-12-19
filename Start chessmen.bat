@echo off
title chessmen: chess review
cd /d "%~dp0"
rem Use Python if it's installed, otherwise the built-in PowerShell server (serve.ps1).
where py >nul 2>nul
if %errorlevel%==0 (
  py -3 serve.py
  goto done
)
python --version >nul 2>nul
if %errorlevel%==0 (
  python serve.py
  goto done
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0serve.ps1"
:done
if errorlevel 1 pause
