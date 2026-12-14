# Display Modes

Hero can run Chrome three ways. Choose with the `displayMode` option of a
[Hero session](../basic-client/hero.md) or the `ULX_DISPLAY_MODE` environment variable:

- `headless` (default): Chrome's new headless mode. No window and no display needed.
- `headed`: a Chrome window on the display you already have, such as a desktop. `showChrome: true`
  is the same thing.
- `virtual`: headed Chrome on a virtual display (Xvfb) that Hero starts and stops itself. Linux
  only. Use it on a server that has no display.

```js
const hero = new Hero({ displayMode: 'virtual' });
```

```bash
ULX_DISPLAY_MODE=virtual node my-script.js
```

An explicit `showChrome` or `displayMode` on a session wins over `ULX_DISPLAY_MODE`.

## Virtual display

Hero starts one Xvfb per Core process, the first time a browser needs it, and stops it when the last
browser on it closes. Xvfb picks a free display number itself, so several Core processes can run on
one machine. `DISPLAY` is set only for the Chrome that Hero launches, and your own `DISPLAY` is
ignored.

- **Install Xvfb.** Debian and Ubuntu: `apt-get install xvfb`. Fedora, RHEL and Amazon Linux:
  `dnf install xorg-x11-server-Xvfb`. Alpine: `apk add xvfb`. Arch: `pacman -S xorg-server-xvfb`. If
  Xvfb is missing, the session fails before Chrome starts, with these commands in the error.
- **Screen size.** The virtual screen is 3840x2160 by default, which fits the largest screen Hero
  emulates. Change it with `ULX_VIRTUAL_DISPLAY_SIZE`, eg `ULX_VIRTUAL_DISPLAY_SIZE=2560x1440`. Each
  session still gets the screen and window of its emulated device; the virtual screen only needs to
  be at least that big.
- **Windows.** Each page opens in its own window. Chrome would hide a page in a background tab (no
  painting, no `requestAnimationFrame`), where headless Chrome treats every page as visible. Chrome
  also keeps covered windows painting (`--disable-backgrounding-occluded-windows`), and every page
  acts as focused, as the active page in headless Chrome does.
- **Input.** Headed Chrome ignores input until a page has shown its first frame, so in headed and
  virtual mode an interaction first waits for the document's first paint (at most a second).
- **Rendering.** With no GPU, Chrome renders WebGL in software (SwiftShader), as headless Chrome
  does. Hero passes `--enable-unsafe-swiftshader` in virtual mode, because headed Chrome otherwise
  has no WebGL at all on a machine without a GPU. Hero logs `Browser.Rendering` after launch with
  the renderer Chrome reports and whether it is software, and `browser.rendering` holds the same
  values.
- **Screenshots, recording and replay** work as in headless mode.

## What changes between modes

Measured with Chrome 158 on Linux, with the identity collector from `coherence.test.ts` and the
tamper probe from `agent/main/test/tamper.test.ts`.

Plain Chrome, with no browser emulator:

- **User agent.** Headless says `HeadlessChrome`; virtual says `Chrome`.
- **Screen.** Headless reports 800x600; virtual reports the Xvfb screen (3840x2160 by default).
- **Window.** Headless `outerWidth` x `outerHeight` is 780x580; virtual is the real window
  (1905x2140 on the default screen). The viewport client hints follow.
- **WebGL.** Headed Chrome on a machine with no GPU has none without `--enable-unsafe-swiftshader`
  (Hero adds it in virtual mode).

With Hero's default browser emulator, both modes report the user agent, screen, window and device of
the emulated device, and the coherence test passes in both. The only differences are the random
device each session picks. The tamper probe flags the same functions in both modes (91 in a page and
22 in a worker), so virtual mode neither adds nor removes anything a script can find in JavaScript.

Virtual mode is the real headed browser, so it closes differences that no flag in headless mode can,
such as features that need a window system or a compositor. It does not change the GPU: on a server
with no GPU, both modes draw WebGL in software.

## Memory and CPU

Measured on a 4-core Linux container with no GPU, each session on a page that draws to a canvas on
every animation frame. Memory is the proportional set size of Chrome and Xvfb together.

| Sessions | Headless memory | Headless CPU | Virtual memory | Virtual CPU |
| -------- | --------------- | ------------ | -------------- | ----------- |
| 1        | 391 MB          | 6%           | 509 MB         | 4%          |
| 5        | 691 MB          | 15%          | 812 MB         | 15%         |
| 10       | 1001 MB         | 33%          | 1140 MB        | 32%         |

Virtual mode costs about 120 MB more per Core (Xvfb and the headed browser process), and about the
same per session and in CPU.

## Docker

[`docker/Dockerfile`](https://github.com/Stag-Org/hero/blob/main/docker/Dockerfile) builds an Ubuntu
image with Xvfb, fonts, Chrome's libraries and Node.js, sets `ULX_DISPLAY_MODE=virtual`, and runs
[`docker/example.js`](https://github.com/Stag-Org/hero/blob/main/docker/example.js) as a normal
user. See [`docker/README.md`](https://github.com/Stag-Org/hero/blob/main/docker/README.md).

Docker's default seccomp profile blocks the namespaces Chrome's sandbox needs, so the image sets
`ULX_NO_CHROME_SANDBOX=true` and the container is the boundary. To keep Chrome's sandbox, run the
container with a seccomp profile that allows it (`--security-opt seccomp=<profile>`) and set
`ULX_NO_CHROME_SANDBOX=false`.

## GPU

Not tested yet. With a GPU, headed Chrome renders on the device, so the pixels a WebGL or canvas
test draws come from real hardware. The plan, still to be checked on a GPU instance:

- An NVIDIA instance with the NVIDIA driver and the NVIDIA Container Toolkit, the container started
  with `--gpus all` and `NVIDIA_DRIVER_CAPABILITIES=all` (graphics, not only compute).
- Chrome's ANGLE backend chosen for the device (`--use-angle=vulkan` or `gl`), and
  `--ignore-gpu-blocklist` if Chrome blocks the driver.
- `Browser.Rendering` in the log shows whether Chrome renders on the GPU.
- When a real GPU renders, the session's device profile should come from the same GPU vendor, so the
  name a page reads and the pixels it draws agree.
