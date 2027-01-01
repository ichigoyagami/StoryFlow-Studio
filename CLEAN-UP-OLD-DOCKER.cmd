@echo off
setlocal
PowerShell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\Cleanup-Old-Docker-Version.ps1"
pause
