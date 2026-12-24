# Runs the Stealth Score suites (the four detectors and DoubleAgent) on this Windows machine: tier 3, "matching
# hardware". The Windows profile runs on the OS it claims, so the checks that depend on the OS count for it too.
# For macOS, use run-on-this-machine.sh.
#
# Usage, after `pnpm run build` in the repository root and in research\ (#59):
#   powershell -File research\stealth-score\scripts\run-on-this-machine.ps1
#
# - Everything is served by the tests on this machine (127.0.0.1); no bot-protected site is contacted.
# - Reports go to research\stealth-score\reports\<date>-windows\ (gitignored). Keep them local.
# - Needs: git, openssl (Git for Windows has one), and DoubleAgent's four host names on 127.0.0.1 (the script prints
#   the line to add).
$ErrorActionPreference = 'Stop'

$research = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$repo = Split-Path $research -Parent
if (-not (Test-Path (Join-Path $research 'stealth-score\lib\doubleAgent.js')) -or -not (Test-Path (Join-Path $research 'node_modules'))) {
  Write-Error "Build first: run ``pnpm run build`` in $repo, then in $research"
}

Push-Location (Join-Path $research 'stealth-score')
try {
  $browserId = (node -e "console.log(require('@stag-org/default-browser-emulator').defaultBrowserEngine.id)").Trim()
} finally {
  Pop-Location
}
Write-Host "Default Chrome: $browserId"

# 1. Real Chrome profiles for that Chrome (a clone beside this repository, DA_PROFILES_DATA_DIR, or a cached sparse
#    clone of the default Chrome's profiles only).
$profiles = $env:DA_PROFILES_DATA_DIR
$sibling = Join-Path $repo '..\browser-profile-data'
if (-not $profiles -and (Test-Path (Join-Path $sibling 'profiles'))) {
  $profiles = (Resolve-Path $sibling).Path
}
if (-not $profiles) {
  $profiles = Join-Path $env:LOCALAPPDATA 'hero-stealth-score\browser-profile-data'
  if (-not (Test-Path (Join-Path $profiles '.git'))) {
    git clone --depth 1 --filter=blob:none --sparse https://github.com/Stag-Org/browser-profile-data $profiles
    if ($LASTEXITCODE -ne 0) { Write-Error 'git clone failed' }
  }
  git -C $profiles pull --quiet --depth 1
  git -C $profiles sparse-checkout set --no-cone "/profiles/*--$browserId/"
  if ($LASTEXITCODE -ne 0) { Write-Error 'git sparse-checkout failed' }
}
if (-not (Get-ChildItem -Directory (Join-Path $profiles 'profiles') -Filter "*--$browserId" -ErrorAction SilentlyContinue)) {
  Write-Error "$profiles has no profiles for $browserId. Update it (git pull) or set DA_PROFILES_DATA_DIR."
}
Write-Host "Real Chrome profiles: $profiles"

# 2. A self-signed certificate for DoubleAgent's host names. Hero accepts it in tests (ULX_MITM_ALLOW_INSECURE);
#    the control accepts only this certificate's key.
$certs = Join-Path $research 'double-agent\collect\certs'
if (-not (Test-Path (Join-Path $certs 'fullchain.pem')) -or -not (Test-Path (Join-Path $certs 'privkey.pem'))) {
  $openssl = (Get-Command openssl -ErrorAction SilentlyContinue).Source
  if (-not $openssl -and (Test-Path 'C:\Program Files\Git\usr\bin\openssl.exe')) {
    $openssl = 'C:\Program Files\Git\usr\bin\openssl.exe'
  }
  if (-not $openssl) { Write-Error 'openssl not found: install Git for Windows, or put openssl on PATH' }
  $config = New-TemporaryFile
  Set-Content -Path $config -Encoding ascii -Value @(
    '[req]', 'distinguished_name=dn', '[dn]', '[san]',
    'subjectAltName=DNS:double-agent.collect,DNS:sub.double-agent.collect,DNS:tls.double-agent.collect,DNS:double-agent-external.collect'
  )
  & $openssl req -x509 -newkey rsa:2048 -nodes -keyout (Join-Path $certs 'privkey.pem') `
    -out (Join-Path $certs 'fullchain.pem') -days 30 -subj '/CN=double-agent.collect' -extensions san -config $config
  $exit = $LASTEXITCODE
  Remove-Item $config
  if ($exit -ne 0) { Write-Error 'openssl failed' }
}

# 3. DoubleAgent's host names must resolve to this machine. The script doesn't edit the hosts file itself.
$hostNames = @('double-agent.collect', 'sub.double-agent.collect', 'tls.double-agent.collect', 'double-agent-external.collect')
$wrong = @()
foreach ($name in $hostNames) {
  try {
    $addresses = [System.Net.Dns]::GetHostAddresses($name) | ForEach-Object { $_.ToString() }
  } catch {
    $addresses = @()
  }
  if (-not ($addresses -contains '127.0.0.1' -or $addresses -contains '::1')) { $wrong += $name }
}
if ($wrong.Count) {
  Write-Host "These host names must resolve to 127.0.0.1: $($wrong -join ' ')"
  Write-Host 'Add them once, in a PowerShell window run as administrator, with:'
  Write-Host "  Add-Content -Path `"`$env:SystemRoot\System32\drivers\etc\hosts`" -Value '127.0.0.1 $($hostNames -join ' ')'"
  exit 1
}

# 4. Run both suites.
$reports = Join-Path $research ("stealth-score\reports\{0}-windows" -f (Get-Date -Format 'yyyy-MM-dd'))
$status = 0
$env:HERO_STEALTH_SCORE = '1'
$env:NODE_ENV = 'test'
$env:ULX_DATA_DIR = '.data-test'
$env:NODE_OPTIONS = '--max-old-space-size=4096'
$env:HERO_STEALTH_SCORE_REPORTS = $reports
$env:DA_PROFILES_DATA_DIR = $profiles
Push-Location $research
try {
  foreach ($suite in @('detectors', 'doubleAgent')) {
    pnpm exec jest "stealth-score/test/$suite.test.js" --runInBand --forceExit --testTimeout=120000
    if ($LASTEXITCODE -ne 0) { $status = 1 }
  }
} finally {
  Pop-Location
}

Write-Host ''
foreach ($file in @('summary.txt', 'doubleagent-summary.txt')) {
  $path = Join-Path $reports $file
  if (Test-Path $path) { Get-Content $path; Write-Host '' }
}
Write-Host "Full reports (keep them local): $reports"
exit $status
