# Bot detection tests

Runs Hero, and the same Chrome binary launched plainly (the control), through four open bot detectors, then
compares the two. A check counts against Hero only when Hero does worse than the control, so the runner's own
limits (no GPU, a Linux host behind a Windows or Mac profile) aren't blamed on Hero.

| Detector                                                                      | What it checks                                                                | On a new failure |
| ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | ---------------- |
| [rebrowser-bot-detector](https://github.com/rebrowser/rebrowser-bot-detector) | CDP and automation-tool leaks, launch flags, headless and platform mismatches | fails            |
| [CreepJS](https://github.com/abrahamjuliot/creepjs)                           | fingerprint lies, headless and stealth signals                                | fails            |
| [BotD](https://github.com/fingerprintjs/BotD)                                 | FingerprintJS's open-source bot verdict                                       | fails            |
| [Brotector](https://github.com/kaliiiiiiiiii/brotector)                       | older webdriver checks (last updated 2024)                                    | information only |

Hero runs once per emulated operating system (Windows 11, macOS 15). Hero's own probes for driver traces are in
`end-to-end/test/automationLeaks.test.ts` and run in the Test Matrix.

## Precautions

- **Nothing leaves the machine.** Every page is served by the test itself on `127.0.0.1` and `localhost`. In CI the
  suite runs in a network namespace with only a loopback interface, and the job checks that first. No real site,
  and no bot-protected service, is ever contacted. The vendored detectors are patched where they would call out
  (see `public/PROVENANCE.md`).
- **Pinned detectors.** The detectors are vendored byte for byte at fixed versions, so verdicts only change when
  Hero or Chrome does. Update one in its own pull request with before-and-after results.
- **Full reports stay local.** The public log and job summary show counts per detector and the ids of new
  failures. The full report (every check with its details) is written to `bot-detection/reports/`, which is
  gitignored. CI uploads no report.
- **Known failures don't block.** `baseline.json` lists each known failure with the issue that fixes it. The test
  fails on a failure that isn't listed, and on a listed one that now passes (remove it then). An entry can say
  `mayPass` when its result varies, with the root cause in `why`.
- **Never a required check.**

## Running it

From the repository root, after `yarn build`:

```bash
cd build
# Linux: a network namespace with only loopback, and a virtual display, as CI runs it
sudo ip netns add hero-offline
sudo ip netns exec hero-offline ip link set lo up
sudo ip netns exec hero-offline sudo -u "$USER" env "PATH=$PATH" HERO_BOT_DETECTION=1 NODE_ENV=test \
  ULX_DATA_DIR=.data-test xvfb-run -a -s "-screen 0 1920x1080x24" \
  npx jest bot-detection/test/detectors.test.js --runInBand

# macOS and Windows: no namespace; the control runs headed
HERO_BOT_DETECTION=1 NODE_ENV=test ULX_DATA_DIR=.data-test npx jest bot-detection/test/detectors.test.js --runInBand
```

`HERO_BOT_DETECTION_REPORTS` changes where reports go. `ULX_DEFAULT_BROWSER_ID` picks another installed Chrome, as
in the rest of the suite.

## Reading a failure

- **new**: Hero does worse than the control on a check the baseline doesn't list. Fix it, or add it to
  `baseline.json` with the issue that will fix it.
- **now passing**: a baseline entry no longer fails. Remove it from `baseline.json`.
- **OS-bound**: a check the claimed operating system decides (for example the colour Chrome uses for `ActiveText`
  on Windows). It only warns when the profile's OS differs from the machine's.
- **failing for both**: the control fails it too, so it says something about the machine, not Hero.
