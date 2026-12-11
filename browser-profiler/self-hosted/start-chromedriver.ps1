# Runs a chromedriver that matches this Windows machine's Google Chrome, so profile:self-hosted can
# drive it from another machine. (macOS and Linux: start-chromedriver.sh.)
#
#   powershell -ExecutionPolicy Bypass -File start-chromedriver.ps1 -AllowedIp 198.51.100.4
#
# -AllowedIp is the public IP of the machine running the profiler; nobody else can connect. Leave this
# window open while the profiler works; Ctrl-C stops it. It also opens the port in Windows Firewall
# (run it as Administrator the first time) and downloads chromedriver from Google's Chrome for Testing
# site into %LOCALAPPDATA%\da-chromedriver\<version>\.

param(
  [Parameter(Mandatory = $true)][string]$AllowedIp,
  [int]$Port = 9515
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$chrome = @(
  "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
  "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
  "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe"
) | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $chrome) { throw 'Google Chrome not found. Install it from https://www.google.com/chrome/' }
$version = (Get-Item $chrome).VersionInfo.ProductVersion
Write-Host "Google Chrome $version ($chrome)"

$dir = Join-Path $env:LOCALAPPDATA "da-chromedriver\$version"
$driver = Join-Path $dir 'chromedriver-win64\chromedriver.exe'
if (-not (Test-Path $driver)) {
  New-Item -ItemType Directory -Force -Path $dir | Out-Null
  $zip = Join-Path $dir 'chromedriver.zip'
  try {
    Invoke-WebRequest -UseBasicParsing -OutFile $zip `
      "https://storage.googleapis.com/chrome-for-testing-public/$version/win64/chromedriver-win64.zip"
  } catch {
    # No driver for this exact version: take the newest for the same build (e.g. 159.0.7801)
    $build = ($version -split '\.')[0..2] -join '.'
    $builds = (Invoke-RestMethod 'https://googlechromelabs.github.io/chrome-for-testing/latest-patch-versions-per-build.json').builds
    $latest = $builds.$build.version
    if (-not $latest) { throw "No chromedriver found for Chrome $version" }
    Write-Host "Using chromedriver $latest"
    Invoke-WebRequest -UseBasicParsing -OutFile $zip `
      "https://storage.googleapis.com/chrome-for-testing-public/$latest/win64/chromedriver-win64.zip"
  }
  Expand-Archive -Force -Path $zip -DestinationPath $dir
  Remove-Item $zip
}

$rule = "DoubleAgent chromedriver $Port"
if (-not (Get-NetFirewallRule -DisplayName $rule -ErrorAction SilentlyContinue)) {
  New-NetFirewallRule -DisplayName $rule -Direction Inbound -Protocol TCP -LocalPort $Port `
    -RemoteAddress $AllowedIp -Action Allow | Out-Null
  Write-Host "Opened port $Port in Windows Firewall for $AllowedIp"
} else {
  Set-NetFirewallRule -DisplayName $rule -RemoteAddress $AllowedIp
}

Write-Host "chromedriver on port $Port; allowed: localhost, $AllowedIp"
& $driver "--port=$Port" "--allowed-ips=$AllowedIp" "--allowed-origins=*"
