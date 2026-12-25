# Default browser emulator

The emulator makes each Hero session report one real device: a user agent, operating system, screen,
GPU, cores and memory taken from real Chrome profiles (`emulator-data`) and from the
device catalog (`devices/`). It sets these values in three ways:

1. **Launch flags and DevTools commands.** Chrome reports the value itself, in every frame and
   worker it is sent to, with no page script. A page can't tell it apart from a real machine's.
2. **Request rewriting** in the MITM proxy: header order, client hints, TLS and HTTP/2 settings.
3. **Injected scripts** (`injected-scripts/`), run in every frame and worker before the page's own
   code. They replace getters and functions with JavaScript and hide the replacements
   (`injected-scripts/_utils.ts`).

Injected scripts are the weakest of the three: a replaced function can be found by a page that
inspects it rather than its value (see "What a page can detect" below). So a value goes into a
script only when Chrome has no native control for it (#46).

## Native mode

With `emulation: 'native'` (or `ULX_EMULATION=native`) the emulator emulates nothing (#45): no injected
script, no device override, and none of its launch flags that change what a page sees (Web Bluetooth and
Web Share stay off on Linux, as in Linux Chrome). It keeps the network layer (header order, TLS and HTTP/2
settings of the running Chrome version; Windows data on Linux) and, in headless mode, a user agent override
that only replaces `HeadlessChrome` (`lib/helpers/setNativeUserAgent.ts`, values from
`lib/helpers/nativeEmulation.ts`). Without a script to inject, `setPageDomOverrides` injects nothing, not
even `_utils.ts`. See `docs/advanced-concepts/native-mode.md`.

## Values Chrome sets natively

The emulator sends these to each page, out-of-process frame and worker target as it attaches, before
any page code runs.

| Value                                                                    | Native control                                                        | Code                                        |
| ------------------------------------------------------------------------ | --------------------------------------------------------------------- | ------------------------------------------- |
| User agent, `appVersion`, `platform`, client hints, `Accept-Language`    | `Emulation.setUserAgentOverride` with `platform`, `userAgentMetadata` | `lib/helpers/setUserAgent.ts`               |
| `navigator.hardwareConcurrency`                                          | `Emulation.setHardwareConcurrencyOverride`                            | `lib/helpers/setNativeDeviceOverrides.ts`   |
| `navigator.connection` (`rtt`, `downlink`, `effectiveType`), Chrome 142+ | `Network.overrideNetworkState`                                        | `lib/helpers/setNativeDeviceOverrides.ts`   |
| Timezone                                                                 | `Emulation.setTimezoneOverride`                                       | `lib/helpers/setTimezone.ts`                |
| Locale                                                                   | `Emulation.setLocaleOverride`                                         | `lib/helpers/setLocale.ts`                  |
| Screen and window size, viewport, device pixel ratio                     | `Emulation.setDeviceMetricsOverride`, `Browser.setWindowBounds`       | `lib/helpers/setScreensize.ts`              |
| Web Bluetooth, Web Share (Linux hosts)                                   | `--enable-blink-features=WebBluetooth,WebShare`                       | `lib/helpers/linuxFlaggedFeatures.ts`       |
| Focus                                                                    | `Emulation.setFocusEmulationEnabled`                                  | `lib/helpers/setActiveAndFocused.ts`        |
| Scrollbars (macOS profiles)                                              | `Emulation.setScrollbarsHidden`                                       | `lib/helpers/setScrollbars.ts`              |
| Geolocation                                                              | `Emulation.setGeolocationOverride`                                    | `lib/helpers/setGeolocation.ts`             |
| Pointer and hover media in headless mode                                 | `--blink-settings=primaryHoverType=...`                               | `lib/helpers/configureBrowserLaunchArgs.ts` |

Where they reach, measured on Chrome 130, 135, 143 and 158 (Linux, new headless) with raw DevTools
sessions:

- `setUserAgentOverride` sets `userAgent`, `appVersion` and `platform` in pages and frames. In
  workers it does not: no worker gets the `platform`, and shared and service workers keep the host's
  `userAgent` even when the override is sent to their own target. Client hints reach workers.
- `setHardwareConcurrencyOverride` acts on the target it is sent to: page and same-process frames,
  an out-of-process frame, and dedicated, shared and service workers each need their own. All four
  versions.
- **Removed frames.** A frame removed from its page keeps a usable `navigator`. There Chrome ignores
  the overrides: it reports the host's `platform` and `hardwareConcurrency` (a real Windows machine
  would report its own), and an empty `userAgent` and no `connection` (as any Chrome does). So pages
  keep the scripts for `platform` and `hardwareConcurrency`, and drop the ones for `userAgent`,
  `appVersion` and `rtt`. `test/iframe.test.ts` checks a removed frame.
- `overrideNetworkState` acts on the renderer process: the page's same-site frames and workers get
  it, an out-of-process frame needs its own, and other browser contexts keep their own values.
  Dedicated workers answer "Not supported" and follow their page. Chrome 142 and later (missing in
  135, present in 143; added in protocol revision 1518305). Chrome keeps its usual rounding: it
  reports RTT in steps of 50 ms (a 25 ms override came back as 50), so sessions now pick 50 or 100
  ms; the 25 ms Hero used to report through the script is a value Chrome never shows. Throughput is
  left unlimited, so `downlink` reports Chrome's 10 Mbps cap, as on a fast connection.

## Injected scripts

One row per script in `injected-scripts/`. "Workers": whether it also runs in dedicated, shared and
service workers. "Native control": what Chrome 158 offers instead (its `/json/protocol`, all
domains). The choices are explained below the table.

| Script                                           | What it changes                                                                                                | Workers | Native control                                                                      | Choice                                                      |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------- | ------- | ----------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| `navigator.hardwareConcurrency`                  | `hardwareConcurrency` in pages (removed frames)                                                                | no      | `Emulation.setHardwareConcurrencyOverride`, except in removed frames                | native; script in pages for removed frames                  |
| `navigator`                                      | `platform`; worker `userAgent`, `appVersion`; `rtt` before 142; `userAgentData` before 139; `pdfViewerEnabled` | yes     | `setUserAgentOverride` in pages, except `platform` in removed frames; workers: none | user agent native in pages; script for platform and workers |
| `navigator.deviceMemory`                         | `deviceMemory`, storage quota, `jsHeapSizeLimit`                                                               | yes     | none                                                                                | keep                                                        |
| `window.screen`                                  | `availWidth`, `availHeight`, `availTop`, `availLeft`, `colorDepth`, `pixelDepth`                               | no      | `Emulation.updateScreen`: browser-wide, headless only                               | keep                                                        |
| `WebGLRenderingContext.prototype.getParameter`   | WebGL parameters, extensions, shader precision                                                                 | yes     | none                                                                                | keep                                                        |
| `speechSynthesis.getVoices`                      | voice list                                                                                                     | no      | none                                                                                | keep                                                        |
| `MediaDevices.prototype.enumerateDevices`        | camera device and group ids                                                                                    | no      | none for ids                                                                        | keep                                                        |
| `RTCRtpSender.getCapabilities`                   | the emulated machine's WebRTC send codecs (#282)                                                               | no      | none                                                                                | keep                                                        |
| `mediaCapabilities`                              | `decodingInfo`, `encodingInfo`, WebCodecs `isConfigSupported` answers (#269)                                   | yes     | none                                                                                | keep                                                        |
| `mediaTypes`                                     | `canPlayType`, `MediaRecorder.isTypeSupported` answers (#282)                                                  | no      | none                                                                                | keep                                                        |
| `webrtc`                                         | local IP in ICE candidates and SDP                                                                             | no      | `--force-webrtc-ip-handling-policy` (in use) hides private IPs only                 | keep                                                        |
| `polyfill.add`, `.modify`, `.remove`, `.reorder` | DOM properties that differ between headless and the profiled headed Chrome                                     | no      | none                                                                                | keep, re-measure headed                                     |
| `workerPolyfill`                                 | the emulated system's objects in dedicated, shared and service workers (#271)                                  | yes     | none                                                                                | keep                                                        |
| `error`                                          | removes the emulator's lines from stack traces                                                                 | yes     | none                                                                                | keep                                                        |
| `UnhandledErrorsAndRejections`                   | hides the emulator's own errors from error events                                                              | yes     | none                                                                                | keep                                                        |
| `SharedWorker.prototype`                         | makes blob shared workers wait for the emulator, Chrome before 158 only (158 holds them itself)                | yes     | `Target.setAutoAttach` `waitForDebuggerOnStart` (holds them on Chrome 158)          | keep for Chrome 130/135                                     |
| `Document.prototype.cookie`                      | reports script-set cookies (`FirstPartyCookiesPlugin` only)                                                    | no      | none for script-set cookies                                                         | keep                                                        |
| `console`, `JSON.stringify`                      | debugging aids                                                                                                 | yes     | n/a                                                                                 | off by default                                              |

Choices:

- **Cores** are native since #46, so workers no longer see a replaced getter. Pages keep the script
  because a removed frame would report the host's cores. The config key
  `navigator.hardwareConcurrency` switches both off (`false`, the host's cores) or sets the number
  (`{ concurrency: n }`).
- **User agent** comes from Chrome in pages and frames, so pages no longer see replaced `userAgent`
  and `appVersion` getters (a removed frame reports an empty one, like real Chrome). Workers keep
  the script, because Chrome has no control that reaches them.
- **Platform** keeps the script in pages (removed frames report the host's) and in workers (no
  control).
- **Network RTT** is native on Chrome 142 and later; older Chrome keeps the script.
- **Device memory, WebGL, voices, media device ids, codecs**: Chrome has no control. Each value
  belongs to the emulated operating system and is read together with others (memory with cores and
  the `Device-Memory` header, the GPU with the platform), so reporting the host's value would break
  that coherence (`test/coherence.test.ts`). Keep the scripts.
- **Screen insets and colour depth**: `Emulation.addScreen` and `updateScreen` take work-area insets
  and colour depth, but only in headless mode and for the whole browser, while sessions with
  different screens share one Chrome, and `setDeviceMetricsOverride` replaces the screen with one
  without insets. Keep the script; a browser per screen configuration, or a headed browser on a
  virtual display sized like the device (#54), could make it native.
- **Polyfills** make headless Chrome's DOM match the headed Chrome that was profiled. Web Bluetooth
  and Web Share, most of them before #98, are Chrome's own now: Linux Chrome has them behind a flag,
  which Hero turns on (`lib/helpers/linuxFlaggedFeatures.ts`). BarcodeDetector stays a polyfill
  (macOS only): the flag is per browser, one browser serves sessions of several operating systems,
  and in a worker Chrome installs flagged interfaces after the emulator's script has run, so it
  couldn't be deleted for the others. Re-measure the rest in headed mode (#54).
- **error, UnhandledErrorsAndRejections, SharedWorker, cookie** exist to hide or support the
  emulator itself, not to set a device value.

### Reporting the truth instead of a script

For a value with no native control, reporting the host's real value is the better choice when the
claim can't be backed by behaviour: a GPU name whose rendering doesn't match is worse than a true,
plausible one. Today every kept script reports a value that belongs to the emulated operating system
and that pages read together with other values (GPU with platform, memory with cores, screen with
window), so a host value would break that coherence (`test/coherence.test.ts`). The exception is
rendering itself: WebGL and canvas pixels and audio output are the host's, and no script can
change them. Fonts are the claimed system's on a Linux host, through free look-alike fonts and a
fontconfig file per claimed system (#265). A macOS or Windows host can't hide its fonts from Chrome,
so a session there that claims another system shows the host's fonts, and Hero logs
`FontSets.hostFontsShow` once per claimed system (#345): claim another system from a Linux host or
Hero's Docker image. Running headed with a real GPU of the claimed vendor (#54) or a patched build are the
only ways to make those agree.
[`docs/decisions/patched-chromium.md`](../../docs/decisions/patched-chromium.md) weighs the second.

## What a page can detect

`test/tamper.test.ts` runs the probe in `test/assets/tamperProbes.ts` against every getter, setter
and method a page or worker can reach (about 9,000 in a page, 2,700 in a worker). It first runs on a
Chrome with no emulator, where it must find nothing, then on a macOS session and lists what it
finds. On Chrome 158 (2026-12-15, #98), 36 functions in a page and 19 in a worker are flagged, and
all for one check:

- **classExtends**, every replaced function: `class extends fn {}` fails with an error message that
  contains the replacement's JavaScript source, not `[native code]`. V8 prints the function's real
  source there, bypassing the masked `Function.prototype.toString`.

This one stays in JavaScript. V8 prints a Proxy's target there, so a Proxy of Chrome's function
would pass, but an object whose prototype is a Proxy names its stack frames `Object.toString`
instead of `Function.toString`, and CreepJS checks exactly that on every function
(`Object.create(fn).toString()`, the probe's `toStringFrame` check). So replacements and polyfills
are JavaScript functions shaped like Chrome's, and the way to remove a finding is to stop replacing
the function: a native control, or a value Chrome already reports. The test lists each remaining
replacement with its reason, so a new one fails the test and a removed one shrinks the list.

Fixed in #98: the polyfills' prototype cycles (`cyclicProto`), and getters that gave another frame's
object the host's value (`crossRealm`: screen, `deviceMemory`, `hardwareConcurrency`, `platform` now
answer for any object of their type).

Values Chrome sets natively everywhere are not replaced, so the probe can't flag them: `userAgent`,
`appVersion` and (Chrome 142+) `rtt` in pages, `hardwareConcurrency` and `rtt` in workers. The test
fails if it does.
