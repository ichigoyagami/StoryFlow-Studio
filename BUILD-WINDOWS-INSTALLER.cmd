@echo off
setlocal
cd /d "%~dp0"
title StoryFlow Studio - x64 Native Installer Builder

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 22 or later is required.
  pause
  exit /b 1
)

echo Installing locked dependencies...
call npm ci
if errorlevel 1 goto :failed

echo Building the StoryFlow Studio x64 application...
call npm run desktop:unpacked
if errorlevel 1 goto :failed

set "PAYLOAD=%~dp0release\StoryFlow-Studio-1.5.2-r4-payload.zip"
set "OUTPUT=%~dp0release\StoryFlow-Studio-Setup-1.5.2-r4-x64.exe"
if exist "%PAYLOAD%" del /q "%PAYLOAD%"
if exist "%OUTPUT%" del /q "%OUTPUT%"

echo Creating the application payload...
powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -Command "Compress-Archive -LiteralPath '%~dp0release\win-unpacked' -DestinationPath '%PAYLOAD%' -CompressionLevel NoCompression"
if errorlevel 1 goto :failed

echo Joining the validated x64 setup shell and payload...
node scripts\join-windows-installer.mjs windows-installer\StoryFlow-Setup-1.5.2-x64.stub "%PAYLOAD%" "%OUTPUT%"
if errorlevel 1 goto :failed

node scripts\validate-windows-installer.mjs "%OUTPUT%"
if errorlevel 1 goto :failed

powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -Command "$zip=[IO.Compression.ZipFile]::OpenRead('%PAYLOAD%');try{if(-not($zip.Entries.FullName -contains 'win-unpacked/StoryFlow Studio.exe')){throw 'StoryFlow Studio.exe is missing from the payload'}}finally{$zip.Dispose()}"
if errorlevel 1 goto :failed

del /q "%PAYLOAD%"
echo.
echo SUCCESS
echo %OUTPUT%
echo.
echo Setup defaults to C:\Program Files\Rifat.Echo\StoryFlow Studio.
echo The user can change it with Browse before installation starts.
explorer "%~dp0release"
pause
exit /b 0

:failed
echo.
echo The installer build did not complete. Copy the final error shown above.
pause
exit /b 1
