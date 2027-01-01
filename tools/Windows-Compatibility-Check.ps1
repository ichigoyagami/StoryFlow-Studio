$ErrorActionPreference = 'Continue'
$reportPath = Join-Path $PSScriptRoot 'StoryFlow-Compatibility-Report.txt'
$appPath = Join-Path $PSScriptRoot 'StoryFlow Studio.exe'

$lines = [System.Collections.Generic.List[string]]::new()
$lines.Add('StoryFlow Studio Windows compatibility report')
$lines.Add(('Created: {0:u}' -f (Get-Date)))
$lines.Add(('Windows: {0}' -f [System.Environment]::OSVersion.VersionString))
$lines.Add(('64-bit operating system: {0}' -f [System.Environment]::Is64BitOperatingSystem))
$lines.Add(('Process architecture: {0}' -f $env:PROCESSOR_ARCHITECTURE))
$lines.Add(('Processor identifier: {0}' -f $env:PROCESSOR_IDENTIFIER))
$lines.Add(('PowerShell: {0}' -f $PSVersionTable.PSVersion))
$lines.Add(('Folder: {0}' -f $PSScriptRoot))

if (Test-Path -LiteralPath $appPath) {
    $item = Get-Item -LiteralPath $appPath
    $hash = Get-FileHash -LiteralPath $appPath -Algorithm SHA256
    $lines.Add(('Application size: {0} bytes' -f $item.Length))
    $lines.Add(('Application SHA-256: {0}' -f $hash.Hash))
    $lines.Add('Expected application architecture: x64')
} else {
    $lines.Add('ERROR: StoryFlow Studio.exe is missing. Extract the complete ZIP first.')
}

$lines.Add('')
if (-not [System.Environment]::Is64BitOperatingSystem) {
    $lines.Add('RESULT: This edition requires 64-bit Windows 10 or Windows 11.')
} elseif (-not (Test-Path -LiteralPath $appPath)) {
    $lines.Add('RESULT: The portable package is incomplete.')
} else {
    $lines.Add('RESULT: Windows architecture and package presence checks passed.')
}

$lines | Set-Content -LiteralPath $reportPath -Encoding UTF8
$lines | ForEach-Object { Write-Host $_ }
Write-Host ''
Write-Host "Report saved to: $reportPath"
