@echo off
rem Double-click to install Argo-Link on this Windows PC.
if not exist "%~dp0install.ps1" (
  echo This file was opened from inside the zip. Close this window, right-click the zip, choose Extract All, then double-click Install Argo-Link.cmd in the extracted folder.
  pause
  exit /b 1
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install.ps1"
pause
