@echo off
setlocal
cd /d "%~dp0"

if not exist "StoryFlow Studio.exe" (
  echo StoryFlow Studio.exe was not found in this folder.
  echo Extract the complete ZIP before running this file.
  pause
  exit /b 1
)

start "StoryFlow Studio" "StoryFlow Studio.exe"
exit /b 0
