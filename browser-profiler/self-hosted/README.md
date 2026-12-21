# Collecting profiles on your own machines (instead of BrowserStack)

`profile:self-hosted` produces the same two outputs as the BrowserStack workflows, in the same places in
`browser-profile-data`:

- `profiles/<os>--chrome-<major>-0/`: the full DoubleAgent profile (what `profile:browserstack` makes)
- `profiled-doms/browserstack/<os>--chrome-<major>-0--headed-selenium/`: the second DOM dump (what
  `profile:dom-browserstack` makes; the folder keeps its name because the DOM bridger looks for it there)

It also records each browser's user agent in `real-user-agents/data/external-raw/browserstack/userAgents.json`,
the file `importBrowserstackUserAgents` fills when BrowserStack is used.

The browsers are real Google Chrome on machines you control, driven through Selenium exactly as BrowserStack
drives them (same Chrome switches). Each browser machine only runs Chrome and a matching **chromedriver**. One
machine, usually your Mac, has this repo built and runs the profiler, which drives every browser machine
over the network.

```
 your Mac ── runs profile:self-hosted ──┬── chromedriver on the Mac ──── Chrome (macOS)
                                        └── chromedriver on a Win VM ─── Chrome (Windows 11)
                       all the Chromes visit ──> the DoubleAgent server (double-agent/server/)
```

The DoubleAgent server must be up first (`double-agent/server/README.md`).

## What you need

| Machine | For | Suggested | Approximate cost |
|---|---|---|---|
| Your Mac | macOS profile, and runs the profiler | any Mac with current macOS and Google Chrome | free |
| Windows 11 VM | Windows 11 profile | Azure, image "Windows 11 Pro", size D2s_v5 (2 vCPU, 8 GB) | about $0.20 an hour; a run plus setup is 2 to 3 hours, so under $1 |
| Windows 10 VM (optional) | Windows 10 profile | the same with a "Windows 10 Pro" image | under $1 |
| A second Mac (optional) | another macOS version | an AWS EC2 Mac instance | about $16 to $21: AWS bills Macs for at least 24 hours |

**Use desktop Windows, not Windows Server.** Server images (AWS's only Windows option, and Azure's default)
report the same version numbers as Windows 11 but have different fonts, codecs and features, so their profile
would be wrong for Windows 11. Azure's Windows 10/11 desktop images ask you to confirm a license that allows
them in the cloud (Microsoft 365 E3/E5 or Business Premium, or a Visual Studio subscription). Without one, any
real Windows 11 PC works just as well: run step 3 on it instead. Delete VMs when the run is done.

## 1. Your Mac: build the profiler

```bash
# Node 24 and pnpm (skip what you have). Node 24 still ships corepack; Node 25+ doesn't
curl -fsSL https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.3/install.sh | bash   # then open a new terminal
nvm install 24 && corepack enable pnpm

# Clone both repos side by side, data first: the build fixes the path to browser-profile-data when it finds it
mkdir -p ~/stag && cd ~/stag
git clone https://github.com/Stag-Org/browser-profile-data.git
git clone https://github.com/Stag-Org/hero.git && cd hero
git checkout claude/project-thread-mvd9q1   # PR #9; use main once it and #2 have merged
git submodule update --init --depth 1 browser-emulator-builder/data
pnpm run build:simple
```

## 2. Your Mac: start its chromedriver

Update Google Chrome to the version you are collecting (chrome://settings/help), then in a second terminal:

```bash
~/stag/hero/browser-profiler/self-hosted/start-chromedriver.sh
```

It downloads the chromedriver that matches your Chrome and listens on port 9515, for this Mac only.
Leave it running.

## 3. Windows VM: start its chromedriver

1. Find your Mac's public IP: `curl https://api.ipify.org`.
2. Create the VM (Azure portal → Virtual machines → Create; image **Windows 11 Pro**; size D2s_v5). In its
   network settings allow inbound **RDP (3389)** and **TCP 9515**, both from your Mac's public IP only.
3. Connect with Remote Desktop (Windows App on the Mac), install Google Chrome from google.com/chrome, and let
   it update to the version you are collecting.
4. Copy `browser-profiler/self-hosted/start-chromedriver.ps1` onto the VM (paste it into Notepad and save it),
   then in **PowerShell as Administrator**:
   ```powershell
   powershell -ExecutionPolicy Bypass -File start-chromedriver.ps1 -AllowedIp <your Mac's public IP>
   ```
   Leave that window, and the Remote Desktop session, open while the profiler runs: Chrome opens visibly in it.

## 4. Your Mac: run the profiler

```bash
cd ~/stag/hero
SELENIUM_URLS="http://localhost:9515 http://<windows VM IP>:9515" \
DA_COLLECT_CONTROLLER_HOST=http://<MAIN_DOMAIN>:3000 \
DA_CONTROLLER_TOKEN=<collect-controller's token> \
  pnpm --filter @stag-org/unblocked-browser-profiler run profile:self-hosted
```

`DA_CONTROLLER_TOKEN` is `DA_CONTROLLER_TOKEN` in the server's `~/double-agent/.env` (the repository secret of the
same name). collect-controller answers only requests that carry it, and the server's firewall must let your Mac's
address reach port 3000 (`CONTROLLER_ALLOW_FROM`, see
[double-agent/server/README.md](../../double-agent/server/README.md#collect-controllers-token)).

For each address it reads the OS from chromedriver (e.g. `windows-11`, `mac-os-15`) and the Chrome version
from the browser, prints the profile it is making (e.g. `windows-11--chrome-159-0`), runs it, and ends with a
summary. Machines run one after another. It skips work that is already in `browser-profile-data`, so if it
stops partway, run it again. Useful extras:

| Variable | Does |
|---|---|
| `BROWSER_ID=chrome-159` | only profile browsers whose id contains it |
| `PLUGIN_IDS=tls-clienthello,http2-session` | only run those plugins (and skip the DOM dump unless `browser-dom-environment` is listed) |
| `OS_ID=windows-11` | override the OS id when there's one address |
| `MACHINE_NAME=studio` | a further machine for a user agent that already has a profile: saves to `profiles/<userAgentId>@studio/`, which DoubleAgent merges into its probes (a value either machine has passes), and skips the DOM dump and user agent record |

## 5. Save the results

```bash
cd ~/stag/browser-profile-data && git add -A && git commit -m "chore(profiles): chrome 159 (self-hosted)" && git push
cd ~/stag/hero && pnpm --filter @stag-org/real-user-agents run update   # regenerates user agent data from userAgents.json
git checkout -b chrome-159-user-agents && git commit -am "chore(real-user-agents): chrome 159" && git push -u origin HEAD
```

Then open a pull request for the `hero` branch, and delete the VMs.

## How this data differs from BrowserStack's

- **Fewer operating systems.** BrowserStack gave seven (macOS 12 to 26, Windows 10 and 11). Here you get one
  profile per machine. Hero can only emulate Chrome 159 accurately on the systems you profiled; for the rest,
  the emulator data step (#5) has to reuse older data or leave them out.
- **The machine's own hardware and software show.** Fonts, the WebGL/GPU renderer (cloud VMs have no GPU, so
  Windows reports a software renderer), screen size, speech voices and codecs all come from your machines. The
  same is true of BrowserStack's machines, which are also VMs; they just differ in other ways. The DOM bridger's
  "BrowserStack indicator" patterns were learned from BrowserStack sessions and simply find nothing to strip here.
- **The same browser and automation.** Real Google Chrome, driven by chromedriver with the same switches, visiting
  the same DoubleAgent pages, so TLS, HTTP/2, headers and the DOM itself should match what BrowserStack would
  record for the same OS.
- **Linux is unchanged.** BrowserStack never covered Linux; its DOM dumps come from Docker
  (`profile:dom-local` with `RUN_DOCKERS=1`), as before.
