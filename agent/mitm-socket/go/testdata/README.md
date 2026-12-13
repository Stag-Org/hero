# ClientHello fixtures for `emulate_tls_test.go`

| File | What it is | Source |
| --- | --- | --- |
| `chrome-143-windows-11-clienthello.json` | Real Chrome 143 ClientHello on Windows 11, as profiled by DoubleAgent | `as-chrome-143-0/as-windows-11/clienthello.json` in [unblocked-emulator-data](https://github.com/ulixee/unblocked-emulator-data) at `2de1941` (MIT) |
| `chrome155_clienthello.hex` | First TLS record of real Chrome 155.0.8059.40 (macOS arm64, 2026-10-06), captured with Wireshark | `testdata/chrome155_clienthello.hex` in [uTLS](https://github.com/refraction-networking/utls) at `360383f` (BSD-3-Clause); its `chrome155_clienthello.md` describes the capture |
| `chrome-158-mac-os-15-clienthello.json`, `chrome-158-windows-11-clienthello.json` | Real Chrome 158 ClientHellos profiled by DoubleAgent on BrowserStack (2026-12-13) | `as-chrome-158-0/as-<os>/clienthello.json` in [Stag-Org/unblocked-emulator-data](https://github.com/Stag-Org/unblocked-emulator-data) at `2aac20a` |

The tests ignore GREASE values and extension order (Chrome shuffles extensions) and compare cipher suites,
extension set, supported groups, key share groups, signature algorithms, supported versions, ALPN, ALPS and the
`trust_anchors` body. They also compute JA4. To check any other capture, run
`HERO_CLIENTHELLO_JSON=<path>/clienthello.json HERO_CLIENTHELLO_ID=chrome-<major> go test -run TestChromeHelloMatchesProfiledHellos .`

Cipher order: BoringSSL puts ChaCha20 first when the CPU has no AES acceleration. Some BrowserStack Windows VMs
capture that order (Chrome 140 and 158 on Windows 11 and 158 on Windows 10, but not 141-143). Real desktops have
AES-NI and send AES first, as Hero does, so for those captures the test compares the cipher suites as a set.
