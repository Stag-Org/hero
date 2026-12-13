# Devices

Every session reports the GPU of one real device from [devices.json](./devices.json), picked for the session's operating system, its version and its client hint `architecture` (an Apple GPU only on Apple silicon, a Direct3D renderer only on Windows). More common devices are picked more often (`weight`).

The chosen device is stored in the session's `deviceProfile` (`deviceId`, `webGlParameters`, `webGlExtensions`, `webGlShaderPrecisionFormats`), so a saved user profile keeps it. A caller can choose a device by setting `deviceProfile.deviceId`, or set the WebGL values directly. A user profile saved before this catalog holds the old single pair (`Intel Inc.` / `Intel Iris OpenGL Engine`): it gets a device once, with a log line.

The injected script `WebGLRenderingContext.prototype.getParameter.ts` reports the device in pages, iframes and workers (`OffscreenCanvas`), for WebGL 1 and WebGL 2:

- `getParameter`: the vendor and renderer (only after the page enabled `WEBGL_debug_renderer_info` on that context, as in Chrome), and the captured limits.
- `getSupportedExtensions` and `getExtension`: only the device's extensions. Hero can hide an extension the host's Chrome has, but can't add one it lacks, so a session reports the extensions both have.
- `getShaderPrecisionFormat`: the captured formats.

## What it can't change

- **Drawn pixels.** Canvas and WebGL pixels come from the machine that runs Chrome. On a server without a GPU that is SwiftShader, the same for every session on similar hosts, whatever GPU is reported. A site that draws a scene and hashes it can see this.
- **Limits above the host's.** A session reports the device's limits (eg, a texture size of 16384) even where the host supports less (SwiftShader: 8192). A site that actually uses that size gets an error.
- **WebGPU.** `navigator.gpu.requestAdapter()` answers as the host's Chrome does: no adapter on a server without a GPU.

## Where the values come from

| What                                | Source                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Renderer strings and weights        | [Apify fingerprint-suite](https://github.com/apify/fingerprint-suite), `fingerprint-generator` 3.0.0 (data of 2026-12-01): the share of each `videoCard` among Chrome on Windows and Chrome on macOS records. Records of virtual machines and spoofing tools (SwiftShader, Microsoft Basic Render Driver, `Intel Iris OpenGL Engine` on Windows) are left out.                                                                                                                                                                                 |
| Apple silicon limits and extensions | The fork's Chrome 158 profile of a BrowserStack Mac with an Apple M2 (`Stag-Org/browser-profile-data`, `profiles/mac-os-15--chrome-158-0/browser-fingerprints.json`). The M1, M4 and M6 profiles have the same values.                                                                                                                                                                                                                                                                                                                         |
| Intel Mac limits and extensions     | The fork's Chrome 158 profile of a BrowserStack Mac with Intel UHD Graphics 630 (`profiles/mac-os-13--chrome-158-0`).                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Windows limits and extensions       | The fork's Chrome 158 profile of a BrowserStack Windows 11 machine. It is a virtual machine (Microsoft's software renderer), but Chrome draws through Direct3D 11 there as on any Windows PC, and ANGLE sets these limits from the Direct3D feature level alone ([`renderer11_utils.cpp`](https://github.com/google/angle/blob/main/src/libANGLE/renderer/d3d/d3d11/renderer11_utils.cpp), `GenerateCaps`). NVIDIA GPUs report one less vertex uniform vector (`skipVSConstantRegisterZero`). The extensions may be fewer than a real GPU has. |
| Minimum macOS of Apple silicon      | The macOS that was current when the chip's first Mac went on sale (M1: 11, M2: 12, M4: 15, M5: 26). Intel Macs end at macOS 26.                                                                                                                                                                                                                                                                                                                                                                                                                |

`importProfileCapture.cjs` turns a profile of `browser-profile-data` into a capture:

```bash
node plugins/default-browser-emulator/devices/importProfileCapture.cjs ../browser-profile-data/profiles/mac-os-15--chrome-158-0
```

## Adding a device

1. On the real machine, open [capture-device.html](./capture-device.html) in an ordinary Chrome (no extensions, no remote desktop session, the machine's own screen). It reads the GPU (WebGL 1 and 2, WebGPU), the screen and the hardware, and prints them as JSON.
2. Add the capture to `captures` (`webGl` holds `parameters`, `extensions` and `shaderPrecisionFormats` as the page printed them) and a device to `devices`, with its `vendor` and `renderer` exactly as printed. Never type a renderer string from memory.
3. Give it a `weight` from the Apify data, and `minOsVersion` / `maxOsVersion` where the device can't run every version.
4. Run `test/devices.test.ts`, and `test/coherence.test.ts` on Linux.
