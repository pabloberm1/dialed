# Build this Dialed watch face on Windows.
#
#   .\build.ps1             build for every watch in manifest.xml
#   .\build.ps1 fr265       build for one watch
#
# If Windows says running scripts is disabled, run it this way instead (nothing to change system-wide):
#   powershell -ExecutionPolicy Bypass -File .\build.ps1 fr265
#
# Then copy bin\<name>-<device>.prg to the watch's GARMIN\APPS folder in File Explorer (see INSTALL.md).
# Needs Garmin's Connect IQ SDK (free, but Garmin's license doesn't let us bundle it) and Java.
# Made with Dialed: https://github.com/pabloberm1/dialed
param([string]$Device = "")
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

$App = "__APP__"
$Products = "__PRODUCTS__".Split(" ")

function Fail($msg, [string[]]$lines) {
  Write-Host ""
  Write-Host "X $msg" -ForegroundColor Red
  foreach ($l in $lines) { Write-Host "  $l" }
  Write-Host ""
  exit 1
}

# Java
$java = Get-Command java -ErrorAction SilentlyContinue
if (-not $java -and $env:JAVA_HOME) { $env:Path = "$env:JAVA_HOME\bin;$env:Path"; $java = Get-Command java -ErrorAction SilentlyContinue }
if (-not $java) {
  Fail "Java isn't installed (Garmin's compiler needs it)." @("Install it from https://adoptium.net (Temurin), then run .\build.ps1 again.")
}
# Through cmd: Windows PowerShell 5.1 turns a native program's stderr into errors when ErrorActionPreference is Stop.
$javaVersion = ""
$verLine = (cmd /c "java -version 2>&1" | Select-Object -First 1) -as [string]
if ($verLine -match 'version "([^"]+)"') { $javaVersion = $Matches[1] }
$javaMajor = 0
if ($javaVersion -match '^1\.(\d+)') { $javaMajor = [int]$Matches[1] } elseif ($javaVersion -match '^(\d+)') { $javaMajor = [int]$Matches[1] }
if ($javaMajor -gt 0 -and $javaMajor -lt 8) {
  Fail "Java $javaVersion is too old for Garmin's compiler." @("Install a current Java from https://adoptium.net (Temurin), then run .\build.ps1 again.")
}
Write-Host "OK Java $javaVersion" -ForegroundColor Green

# Connect IQ SDK
$garmin = Join-Path $env:APPDATA "Garmin\ConnectIQ"
$sdk = $env:CIQ_SDK
if (-not $sdk -or -not (Test-Path "$sdk\bin\monkeyc.bat")) {
  $cfg = Join-Path $garmin "current-sdk.cfg"
  if (Test-Path $cfg) { $sdk = (Get-Content $cfg -TotalCount 1).Trim().TrimEnd("\", "/") }
}
if (-not $sdk -or -not (Test-Path "$sdk\bin\monkeyc.bat")) {
  $found = Get-ChildItem (Join-Path $garmin "Sdks") -Directory -ErrorAction SilentlyContinue | Sort-Object Name | Select-Object -Last 1
  if ($found) { $sdk = $found.FullName }
}
if (-not $sdk -or -not (Test-Path "$sdk\bin\monkeyc.bat")) {
  Fail "Garmin's Connect IQ SDK isn't installed." @(
    "1. Download the SDK Manager: https://developer.garmin.com/connect-iq/sdk/",
    "2. Open it, sign in with your Garmin account, and download the latest SDK.",
    "3. In the Devices tab, download your watch ($($Products -join ', ')).",
    "Then run .\build.ps1 again. (Or set `$env:CIQ_SDK to the SDK folder.)")
}
Write-Host "OK Connect IQ SDK: $(Split-Path $sdk -Leaf)" -ForegroundColor Green

$wanted = if ($Device) { @($Device) } else { $Products }
$targets = @()
$missing = @()
foreach ($d in $wanted) {
  if ($Products -notcontains $d) { Fail "$d isn't in this face's manifest.xml." @("Built for: $($Products -join ', ')") }
  if (-not (Test-Path -LiteralPath (Join-Path $garmin "Devices\$d"))) {
    # One watch's files missing shouldn't stop the others; asked for by name, it should.
    if ($Device) { Fail "The SDK doesn't have the $d device files yet." @("Open the Connect IQ SDK Manager, go to Devices, and download $d.") }
    Write-Host "! Skipping ${d}: the SDK doesn't have its device files. Download $d in the SDK Manager's Devices tab to build it." -ForegroundColor Yellow
    $missing += $d
  } else { $targets += $d }
}
if ($targets.Count -eq 0) {
  Fail "The SDK doesn't have the device files for any of this face's watches ($($Products -join ', '))." @("Open the Connect IQ SDK Manager, go to Devices, and download your watch.")
}

# Developer key
$key = if ($env:DIALED_KEY) { $env:DIALED_KEY } else { Join-Path $HOME ".dialed\developer_key.der" }
if (-not (Test-Path -LiteralPath $key)) {
  $openssl = Get-Command openssl -ErrorAction SilentlyContinue
  if (-not $openssl) {
    Fail "No developer key yet, and OpenSSL isn't installed to make one." @(
      "Easiest: in VS Code with the Monkey C extension, run 'Monkey C: Generate a Developer Key',",
      "then set `$env:DIALED_KEY to that .der file and run .\build.ps1 again.",
      "Or install OpenSSL (it comes with Git for Windows) and run again.")
  }
  New-Item -ItemType Directory -Force (Split-Path $key) | Out-Null
  $pem = $key -replace "\.der$", ".pem"
  $ErrorActionPreference = "Continue"
  & openssl genrsa -out $pem 4096 2>$null
  & openssl pkcs8 -topk8 -inform PEM -outform DER -in $pem -out $key -nocrypt
  $ErrorActionPreference = "Stop"
  if (-not (Test-Path -LiteralPath $key)) { Fail "Couldn't make a developer key with OpenSSL." @("Set `$env:DIALED_KEY to an existing Connect IQ developer key (.der) and run again.") }
  Write-Host "OK Made a developer key at $key (keep it: updates must be signed with the same key)" -ForegroundColor Green
}

New-Item -ItemType Directory -Force bin | Out-Null
$failed = @()
foreach ($d in $targets) {
  $out = "bin\$App-$d.prg"
  Write-Host "==> Building $out"
  Remove-Item -LiteralPath $out -ErrorAction SilentlyContinue
  $ErrorActionPreference = "Continue"
  try {
    & "$sdk\bin\monkeyc.bat" -d $d -f monkey.jungle -o $out -y "$key" -r
  } finally {
    # Ctrl-C lands here too: don't leave a half-written .prg that looks finished.
    $ErrorActionPreference = "Stop"
    if ($LASTEXITCODE -ne 0) { Remove-Item -LiteralPath $out -ErrorAction SilentlyContinue }
  }
  if (Test-Path -LiteralPath $out) { Write-Host "OK Built $out" -ForegroundColor Green }
  else { Write-Host "! The build for $d failed (see the messages above)." -ForegroundColor Yellow; $failed += $d }
}
if ($failed.Count -gt 0) {
  Fail "Couldn't build: $($failed -join ', ')" @("Java $javaVersion, SDK $(Split-Path $sdk -Leaf).", "Please open an issue with the messages above: https://github.com/pabloberm1/dialed/issues")
}
if ($missing.Count -gt 0) { Write-Host "! Not built (no device files in the SDK): $($missing -join ', ')" -ForegroundColor Yellow }
Write-Host ""
Write-Host "Next: plug in the watch, open it in File Explorer (This PC > your watch > Internal Storage > GARMIN > APPS)"
Write-Host "and copy the .prg from the bin folder there. Unplug, then pick the face on the watch."
