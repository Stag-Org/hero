# Runs the Stealth Score suites (the four detectors and DoubleAgent) on this Windows machine: tier 3, "matching
# hardware". The Windows profile runs on the OS it claims, so the checks that depend on the OS count for it too.
# For macOS, use run-on-this-machine.sh.
#
# Usage, after `pnpm run build` in the repository root and in research\ (#59):
#   powershell -File research\stealth-score\scripts\run-on-this-machine.ps1
#
# - Everything is served by the tests on this machine (127.0.0.1); no bot-protected site is contacted.
# - Reports go to research\stealth-score\reports\<date>-windows-<run>\ (gitignored). Keep them local.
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
# the suites run in research\, where a relative path would mean another folder
if ($profiles -and (Test-Path $profiles)) { $profiles = (Resolve-Path $profiles).Path }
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
  # not a pull: the clone has one commit, and the next one shares no history with it
  git -C $profiles fetch --quiet --depth 1 origin HEAD
  if ($LASTEXITCODE -eq 0) { git -C $profiles reset --quiet --hard FETCH_HEAD }
  if ($LASTEXITCODE -ne 0) { Write-Warning "Could not update $profiles; using the profiles it has" }
  git -C $profiles sparse-checkout set --no-cone "/profiles/*--$browserId/"
  if ($LASTEXITCODE -ne 0) { Write-Error 'git sparse-checkout failed' }
}
if (-not (Get-ChildItem -Directory (Join-Path $profiles 'profiles') -Filter "*--$browserId" -ErrorAction SilentlyContinue)) {
  Write-Error "$profiles has no profiles for $browserId. Update it (git pull) or set DA_PROFILES_DATA_DIR."
}
Write-Host "Real Chrome profiles: $profiles"

# 2. DoubleAgent's host names must resolve to this machine. The script doesn't edit the hosts file itself.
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

# 3. Run both suites. DoubleAgent's creates its own certificate, with openssl.
$reports = Join-Path $research ("stealth-score\reports\{0}-windows-{1}" -f (Get-Date -Format 'yyyy-MM-dd'), [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $reports -Force | Out-Null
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
    pnpm exec vitest run "stealth-score/test/$suite.test.js" --testTimeout=120000
    if ($LASTEXITCODE -ne 0) { $status = 1 }
  }
} finally {
  Pop-Location
}

Write-Host ''
foreach ($file in @('summary.txt', 'doubleagent-summary.txt')) {
  $path = Join-Path $reports $file
  if (Test-Path $path) { Get-Content $path; Write-Host '' }
  else { Write-Warning "Missing summary $file for this run"; $status = 1 }
}
Write-Host "Full reports (keep them local): $reports"
exit $status
