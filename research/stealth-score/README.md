# Stealth Score

Runs Hero, and the same Chrome binary launched plainly (the control), through four open bot detectors and through
DoubleAgent, then compares the two. A check counts against Hero only when Hero does worse than the control, so the
runner's own limits (no GPU, a Linux host behind a Windows or Mac profile) aren't blamed on Hero.

| Detector                                                                      | What it checks                                                                | On a new failure |
| ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | ---------------- |
| [rebrowser-bot-detector](https://github.com/rebrowser/rebrowser-bot-detector) | CDP and automation-tool leaks, launch flags, headless and platform mismatches | fails            |
| [CreepJS](https://github.com/abrahamjuliot/creepjs)                           | fingerprint lies, headless and stealth signals                                | fails            |
| [BotD](https://github.com/fingerprintjs/BotD)                                 | FingerprintJS's open-source bot verdict                                       | fails            |
| [Brotector](https://github.com/kaliiiiiiiiii/brotector)                       | older webdriver checks (last updated 2024)                                    | information only |
| DoubleAgent (`double-agent/` in this repository)                              | ~84,000 values against real Chrome: DOM, TLS, HTTP/2, headers, codecs         | fails            |

Hero runs once per emulated operating system (Windows 11, macOS 15). The four detectors are in
`test/detectors.test.ts`, DoubleAgent in `test/doubleAgent.test.ts`. Hero's own probes for driver traces are in
`end-to-end/test/stealthLeaks.test.ts` and `end-to-end/test/stealthBuiltins.test.ts`. Every suite is opt-in
(`HERO_STEALTH_SCORE=1`) and the Stealth Score workflow runs only when started by hand (Actions > Stealth Score >
Run workflow), so none of it runs on pull requests or on a schedule.

## Precautions

- **Nothing leaves the machine.** Every page is served by the test itself on `127.0.0.1` and `localhost`. In CI the
  suite runs in a network namespace with only a loopback interface, and the job checks that first. No real site,
  and no bot-protected service, is ever contacted. The vendored detectors are patched where they would call out
  (see `public/PROVENANCE.md`).
- **Pinned detectors.** The detectors are vendored byte for byte at fixed versions, so verdicts only change when
  Hero or Chrome does. Update one in its own pull request with before-and-after results.
- **Full reports stay local.** The public log and job summary show counts per detector and the ids of new
  failures. The full report (every check with its details) is written to `stealth-score/reports/`, which is
  gitignored. CI uploads no report.
- **Known failures don't block.** `baseline.json` lists each known failure with the issue that fixes it. The test
  fails on a failure that isn't listed, and on a listed one that now passes (remove it then). An entry can say
  `mayPass` when its result varies, with the root cause in `why`, and `profiles` when only some profiles fail it.
  An entry without an issue is a difference that isn't Hero's to fix (for example the reference machines' window
  size); its `why` says so.
- **Never a required check.**

## Running it

From `research/`, after `pnpm run build` in the repository root and then in `research/` (#59):

```bash
# Linux: a network namespace with only loopback, and a virtual display, as CI runs it
sudo ip netns add hero-offline
sudo ip netns exec hero-offline ip link set lo up
sudo ip netns exec hero-offline sudo -u "$USER" env "PATH=$PATH" HERO_STEALTH_SCORE=1 NODE_ENV=test \
  ULX_DATA_DIR=.data-test xvfb-run -a -s "-screen 0 1920x1080x24" \
  pnpm exec vitest run stealth-score/test/detectors.test.js

# macOS and Windows: no namespace; the control runs headed
HERO_STEALTH_SCORE=1 NODE_ENV=test ULX_DATA_DIR=.data-test pnpm exec vitest run stealth-score/test/detectors.test.js
```

For DoubleAgent, also see the next section. `HERO_STEALTH_SCORE_REPORTS` changes where reports go. `ULX_DEFAULT_BROWSER_ID` picks another installed Chrome, as
in the rest of the suite.

## DoubleAgent

DoubleAgent scores what each browser sends and runs against "probes": the values real Chrome of the same version
produced on real Windows and Mac machines. The test generates the probes on each run from the profiles in
[Stag-Org/browser-profile-data](https://github.com/Stag-Org/browser-profile-data) for the default Chrome, then
loads every DoubleAgent page in Hero and in the control, and compares their scores. It needs:

- **The profiles.** A clone of browser-profile-data next to this repository (`../browser-profile-data`), or its
  path in `DA_PROFILES_DATA_DIR`. Only the default Chrome's profiles are read, so a sparse checkout is enough
  (about 8 MB for Chrome 158):

  ```bash
  git clone --filter=blob:none --sparse https://github.com/Stag-Org/browser-profile-data ../browser-profile-data
  git -C ../browser-profile-data sparse-checkout set --no-cone '/profiles/*--chrome-158-0/'
  ```

- **Its host names on loopback.** `double-agent.collect`, `sub.double-agent.collect`, `tls.double-agent.collect` and
  `double-agent-external.collect` must resolve to `127.0.0.1`. In a network namespace, add them to
  `/etc/netns/<namespace>/hosts`. On macOS or Linux, this adds them to `/etc/hosts`, and `remove` takes them out again
  (`status` says whether they are there):

  ```bash
  sudo research/stealth-score/scripts/hosts.sh add
  ```

- **openssl**, to create a certificate for them. The test creates it in `double-agent/collect/certs/` (gitignored) when
  it's missing or expired; it lasts 30 days. Self-signed is fine: Hero runs with `ULX_MITM_ALLOW_INSECURE=true` in
  tests, and the control accepts only this certificate's public key.

Then run `stealth-score/test/doubleAgent.test.js` the same way as the detectors. It takes about 3 minutes.
DoubleAgent's servers listen on port 3000 and up (`COLLECT_PORT`), and its STUN server on UDP port 3478 (`STUN_PORT`). The TCP plugin is left out: it needs root to
capture packets, and Hero and the control share the machine's TCP stack, so it couldn't tell them apart.

`stealth-score/test/doubleAgentPool.test.js` runs a pool of Hero sessions (20, or `HERO_STEALTH_POOL_SIZE`) as
`windows-11` through DoubleAgent's over-time pages, the way a scraper runs many sessions, and reports what a detector
sees across them: how often a fingerprint repeats (DoubleAgent flags one shared by more than a quarter of sessions),
whether the TLS (JA4) and HTTP/2 (Akamai) fingerprints stay the same for the claimed browser (it fails if not), and
how fast pages are requested. The summary is `doubleagent-pool-summary.txt`; the workflow runs it on plain runs, not
in the Chrome gate.

## Before a new Chrome becomes the default (Chrome gate)

Run the Stealth Score workflow by hand with `browser_id` set to the new Chrome (for example `chrome-160-0`). The job installs `@stag-org/<browser_id>`, runs both
suites on the current default and then on the new Chrome, each with its own control, and compares them with
`lib/chromeGate.ts`. It fails when Hero does worse than the control on a check where it didn't with the current
default, or when a run of the new Chrome is missing or had page errors. Known failures marked `mayPass` vary between
runs, so they don't count. Checks the new Chrome fixes are counted.

The new Chrome needs its emulator data in this commit (`emulator-data/as-<browser_id>`) and its real
Chrome profiles in Stag-Org/browser-profile-data; the job stops early, saying which, when either is missing.

## On matching hardware

On a Mac or a Windows machine, the profile for that OS runs on the OS it claims, so the OS-bound checks count for it.
From the repository root, after `pnpm run build` there and in `research/`:

```bash
research/stealth-score/scripts/run-on-this-machine.sh                        # macOS
powershell -File research\stealth-score\scripts\run-on-this-machine.ps1      # Windows
```

The script finds or fetches the real Chrome profiles, checks the four host names
(it says how to add them, and doesn't edit the hosts file itself), then runs both suites. Reports go to
`stealth-score/reports/<date>-<os>-<run>/`. There is no network namespace on these machines: the pages are still served
locally, and no bot-protected site is contacted. The baseline is kept for the Linux job, so an entry that passes here
shows as "now passing" without being fixed on Linux: read these runs as reports, not as a gate.

## Reading a failure

- **new**: Hero does worse than the control on a check the baseline doesn't list. Fix it, or add it to
  `baseline.json` with the issue that will fix it.
- **now passing**: a baseline entry no longer fails. Remove it from `baseline.json`, or when the line says it passes for
  one profile only, list the others in the entry's `profiles`.
- **OS-bound**: a check the claimed operating system decides (for example the colour Chrome uses for `ActiveText`
  on Windows). It only warns when the profile's OS differs from the machine's.
- **failing for both**: the control fails it too, so it says something about the machine, not Hero.
