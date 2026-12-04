# Installs (or updates) KaraTV on a Fire Stick over the home network.
# Usage, in PowerShell:   .\install-on-firestick.ps1 192.168.x.x
# The first time, the TV asks "Allow USB debugging?": tick "Always allow from this computer", press OK.
param([Parameter(Mandatory = $true)][string]$Ip)

$adb = Join-Path $env:LOCALAPPDATA "Android\Sdk\platform-tools\adb.exe"
if (-not (Test-Path $adb)) { $adb = "C:\platform-tools\adb.exe" }
$apk = Join-Path $PSScriptRoot "app\build\outputs\apk\release\app-release.apk"
if (-not (Test-Path $apk)) { Write-Host "Build the app first (see README: Fire Stick app)."; exit 1 }

& $adb connect "${Ip}:5555"
& $adb -s "${Ip}:5555" wait-for-device
& $adb -s "${Ip}:5555" install -r $apk
if ($LASTEXITCODE -eq 0) {
    & $adb -s "${Ip}:5555" shell am start -n tv.kara.app/.MainActivity | Out-Null
    Write-Host "KaraTV is installed and open on the Fire Stick."
}
