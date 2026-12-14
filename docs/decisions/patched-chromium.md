# Decision: a patched Chromium build

**Status:** decided December 2026: **don't build one now**. Revisit when one of the triggers below
happens. Issue #46, step 5.

## Question

Hero runs Google's own Chrome binaries (republished as `@stag-org/chrome-N-0`, #4) and changes what
they report from outside: DevTools commands where Chrome has one, injected scripts where it doesn't
(see `plugins/default-browser-emulator/README.md`). Rivals such as CloakBrowser (Chromium) and
Camoufox (Firefox) instead patch the browser's C++ so the values are native and the rendering
changes with them. Should Stag-Org build and ship a patched Chromium?

## What only a build can fix

After #46, the values that still need injected scripts are device memory, WebGL parameters, voices,
media device ids, codecs, screen insets and colour depth, and the polyfills that make headless look
headed. A page can detect each replaced function (`test/tamper.test.ts` lists them; every one fails
the `class extends` check), but each of these could also be fixed without a build:

- the `class extends` leak and the polyfills' prototype leak are bugs in the script layer
  (`injected-scripts/_utils.ts`), fixable in JavaScript;
- the polyfills and screen insets mostly disappear in headed mode on a virtual display (#54).

What no script and no DevTools command can change is **what the machine draws and plays**:

- **Canvas and WebGL pixels.** The GPU name can be any catalog device (#22), but the image a WebGL
  scene or a canvas text renders comes from the host's renderer (SwiftShader on a server without a
  GPU). A site that hashes a rendered scene and compares it with the claimed GPU sees a mismatch.
- **Audio.** `OfflineAudioContext` output is computed by the host's CPU and libraries.
- **Fonts.** Text metrics and the list of fonts that render come from the host's installed fonts,
  not from the claimed Windows or macOS machine.
- **Client rects and emoji** follow from the fonts.

A patch can't make SwiftShader draw like an NVIDIA card either. Patched browsers add seeded noise to
canvas, WebGL, audio and rects instead, which hides the host but is itself a known pattern. The
fonts can be fixed without a build by installing the claimed system's fonts in the container (#54's
Docker image is the place). Real GPU rendering needs a GPU instance and headed Chrome (#54).

## What carrying a patch set would cost

- **Rebasing.** Chrome ships a new major every two weeks since Chrome 153. CloakBrowser carries 58
  to 71 C++ patches across canvas, WebGL, audio, fonts, GPU, screen, WebRTC, network timing,
  automation signals and CDP input. Patches in Blink and the GPU process touch code that changes
  often; expect a few days of rebasing and testing per major release, every two weeks.
- **Builds.** One official-config Chromium build needs about 100 GB of disk and a large machine
  (Chromium's docs ask for 8 GB of RAM at least; in practice 32 or more cores and 64 GB to finish in
  one to two hours, longer without a warm cache). Hero ships five targets (Linux, Windows 32 and 64
  bit, macOS Intel and Apple Silicon). Windows can be cross-built on Linux; macOS needs Mac
  hardware. That is five builds per release, 26 releases a year, plus patch releases.
- **Signing and distribution.** Builds must be signed for macOS (Hero already re-signs Chrome there)
  and should be for Windows, and stored and published like today's packages.
- **What an unofficial build loses.** A Chromium build is not Chrome. Without Google's licence it
  has no Widevine (`navigator.requestMediaKeySystemAccess('com.widevine.alpha')` fails), and
  proprietary codecs (H.264, AAC) need a separate patent decision. Both are easy for a site to test
  and would make every session look unlike Chrome, which costs more than the scripts it removes.
- **Measuring.** Each release would need the DoubleAgent and tamper runs repeated against the new
  build, on top of the profiles Stag-Org already collects for Chrome.

## Existing patch sets

- **CloakBrowser**: the wrappers are MIT, but the patches are not published, and the binary is "free
  for personal and commercial use, no redistribution" up to version 146; 148 and later need a paid
  subscription ([PyPI page](https://pypi.org/project/cloakbrowser/)). Not usable as a base.
- **fingerprint-chromium** (adryfish, on ungoogled-chromium): command-line flags for platform,
  brand, cores and GPU strings, plus a seed for noise. Patch files appear in tags about a month
  after each binary, deliberately, and the documentation names no licence
  ([repository](https://github.com/adryfish/fingerprint-chromium)). A month's lag on a two-week
  release cycle means always running two releases behind, which is itself a signal.
- **Camoufox** patches Firefox, not Chromium (MPL-2.0); its approach is a model, its patches don't
  apply.
- **ungoogled-chromium** and **Cromite** (BSD-style and GPL) carry privacy patches, not device
  emulation; they'd be a base to patch on, not a solution.

## Decision

Don't build a patched Chromium now. The values a build would fix are the rendered ones, and a build
can only blur those with noise, while losing Widevine and Google's binary. The cheaper routes come
first:

1. Native DevTools controls for every value that has one (done in #46: cores, network RTT, user
   agent and platform in pages).
2. Fix the script layer's own leaks (the `class extends` source leak and the polyfills' prototype
   leak) in JavaScript.
3. Headed Chrome on a virtual display, with the claimed system's fonts in the image and a real GPU
   where the claim needs one (#54), so the drawn output comes from real hardware.

Revisit if:

- sites are shown to block Hero on rendered output (canvas, WebGL or audio hashes) after #54 ships;
- Chrome removes a DevTools control Hero depends on, or blocks it in headless or headed mode;
- a maintained, openly licensed Chromium patch set appears that tracks Chrome's release within days;
- Stag-Org decides to run a browser build pipeline for other reasons.
