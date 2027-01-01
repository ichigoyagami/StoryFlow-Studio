[CmdletBinding()]
param(
    [string]$OldStoryFlowFolder = "I:\StoryFlow_Studio_Standalone_Rifat_Echo",
    [switch]$RemoveBuiltImage
)

$ErrorActionPreference = "Stop"

Write-Host "StoryFlow Studio - old Docker version cleanup" -ForegroundColor Cyan
Write-Host "This tool only targets the compose project in:" -ForegroundColor Gray
Write-Host $OldStoryFlowFolder -ForegroundColor Yellow
Write-Host ""
Write-Host "Before continuing, export any project you want to keep from the old app." -ForegroundColor Yellow

$composeFile = Join-Path $OldStoryFlowFolder "docker-compose.yml"
if (-not (Test-Path -LiteralPath $composeFile)) {
    throw "No docker-compose.yml was found at '$OldStoryFlowFolder'. Nothing was changed."
}

if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
    throw "Docker was not found. Start Docker Desktop and run this tool again."
}

$answer = Read-Host "Type CLEAN to stop and remove only the old StoryFlow Docker container"
if ($answer -cne "CLEAN") {
    Write-Host "Cancelled. Nothing was changed." -ForegroundColor Green
    exit 0
}

Push-Location -LiteralPath $OldStoryFlowFolder
try {
    if ($RemoveBuiltImage) {
        docker compose down --remove-orphans --rmi local
    } else {
        docker compose down --remove-orphans
    }
    if ($LASTEXITCODE -ne 0) { throw "Docker cleanup returned exit code $LASTEXITCODE." }
}
finally {
    Pop-Location
}

Write-Host ""
Write-Host "The old StoryFlow Docker container has been removed." -ForegroundColor Green
if (-not $RemoveBuiltImage) {
    Write-Host "Its locally built Docker image was preserved. Re-run with -RemoveBuiltImage to remove that image too." -ForegroundColor Gray
}
Write-Host "Your source folder was not deleted. Delete it manually only after checking your exported project." -ForegroundColor Gray
