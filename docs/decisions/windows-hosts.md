# Decision: Hero doesn't support running on Windows

**Status:** decided 2026-12-19 by nicholas: **Hero runs on Linux and macOS only; Windows hosts are not
tested on pull requests.** Revisit if Stag-Org needs to run Hero on a Windows machine.

## Question

Before the fork, Hero supported Windows, Linux and macOS as the machine Hero runs on, and the Test Matrix ran
the whole Jest suite on Windows (`windows-latest`) for every push and pull request. Does the fork
need that?

## Findings

1. **Where Hero runs.** In production Hero always runs on Linux, inside AWS. Development happens on
   macOS. Nothing in Stag-Org runs Hero on a Windows machine.
2. **What the Windows job cost.** It was the slowest job on every pull request (about 15 minutes,
   against about 11 on Linux) and where most intermittent test failures showed up (for example
   Chrome storage stalls and worker timing on Windows runners). Each one held up pull requests that
   didn't touch Windows code.
3. **What it doesn't cover.** The Windows job tests Hero *on* Windows. It has nothing to do with
   emulating Windows: Hero still presents Windows 10 and 11 devices, from Windows Chrome profiles
   collected on BrowserStack or real Windows machines (`browser-profiler`, DoubleAgent). Those
   aren't affected.

## Decision

Hero supports Linux and macOS hosts. Pull requests and pushes run the Test Matrix on Linux only;
macOS stays on demand (the `run-macos` label or a manual run).

- **Test Matrix** (`.github/workflows/lint-and-test.yml`): Windows runs only when the workflow is
  started by hand with "Also run Windows" checked.
- **MITM socket install** (`.github/workflows/mitm-socket-install.yml`): pull requests install on
  Linux only; a manual run still covers Windows x64 and Windows ARM.
- The Windows code paths (for example `domain_socket_windows.go`, Windows Chrome launch handling)
  stay. They are no longer tested on every change, so they may break without anyone noticing.
- Windows emulation (Windows device profiles, Windows Chrome references for DoubleAgent and the
  emulator data) is unchanged.

Revisit if Hero has to run on Windows, for example a customer or a team that runs it there. Then
bring the Windows job back to pull requests and fix whatever broke in between.
