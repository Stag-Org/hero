# ClientHello fixtures for `emulate_tls_test.go`

| File | What it is | Source |
| --- | --- | --- |
| `chrome-143-windows-11-clienthello.json` | Real Chrome 143 ClientHello on Windows 11, as profiled by DoubleAgent | `as-chrome-143-0/as-windows-11/clienthello.json` in [unblocked-emulator-data](https://github.com/ulixee/unblocked-emulator-data) at `2de1941` (MIT) |
| `chrome155_clienthello.hex` | First TLS record of real Chrome 155.0.8059.40 (macOS arm64, 2026-10-06), captured with Wireshark | `testdata/chrome155_clienthello.hex` in [uTLS](https://github.com/refraction-networking/utls) at `360383f` (BSD-3-Clause); its `chrome155_clienthello.md` describes the capture |
| `chrome-159-windows-11-clienthello.json` | Not here yet. Copy `as-chrome-159-0/as-windows-11/clienthello.json` once Stag-Org/hero#5 collects it, or set `HERO_CHROME159_CLIENTHELLO` to any OS's file | |

The tests ignore GREASE values and extension order (Chrome shuffles extensions) and compare cipher suites,
extension set, supported groups, key share groups, signature algorithms, supported versions, ALPN, ALPS and the
`trust_anchors` body. They also compute JA4.
