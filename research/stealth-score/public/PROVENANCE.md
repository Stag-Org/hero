# Vendored detectors

Each folder here is a copy of files from an open-source bot detector, byte for byte as published. Do not edit
them: the changes this suite needs are applied while serving (`patches` in `../lib/detectors.ts`), and a patch
whose text is no longer found fails the run.

To update a detector, replace its files with the new upstream version, update the table below, and run the suite
before and after (see `../README.md`). Put both summaries in the pull request.

| Folder                    | Upstream                                            | Version                                                                                  | Files                                                                                  | Licence                                                                  |
| ------------------------- | --------------------------------------------------- | ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `rebrowser-bot-detector/` | https://github.com/rebrowser/rebrowser-bot-detector | commit `55fa59b9da0610563d896aa956f145ef00431a6b` (2026-10-19)                           | `index.html`, `index.js`, `index.css`, `aba/mid/index.html`, `aba/leaf/index.html`     | MIT, as its `package.json` declares (the repository has no licence file) |
| `creepjs/`                | https://github.com/abrahamjuliot/creepjs            | commit `10aa6724cd33a1015db1574211890518cd04f0cc` (2026-06-11), built files from `docs/` | `index.html`, `creep.js`, `style.min.css`, `favicon.ico`                               | MIT (`LICENSE`)                                                          |
| `botd/`                   | https://www.npmjs.com/package/@fingerprintjs/botd   | 2.0.0                                                                                    | `dist/botd.esm.js`                                                                     | MIT (`LICENSE`)                                                          |
| `brotector/`              | https://github.com/kaliiiiiiiiii/brotector          | commit `98b330999e9928a226ca0c8254dddf909d1583bd` (2024-12-03)                           | `index.html`, `main.js`, `brotector.js`, `style.css`, `favicon.ico`, `assets/test.pdf` | MIT (`LICENSE`)                                                          |

SHA-256 of each file as vendored:

```
f438ed251dc7414ece9d4a2b6941441ad9ffae1a1905817f5f0c7366e701dd86  botd/botd.esm.js
7cb171c5e3e89066a2839bbd26722069fb9aecdb63c6f6c6b6fdd13c9519a01f  brotector/assets/test.pdf
1fa214628e8b36faaee9088e00bfba97679c40f4637f4442b633130f38d24a6d  brotector/brotector.js
982d70a567cd3968adbc60598e77a06244f71642503107e86adbf1d3425b11f1  brotector/favicon.ico
7425dcdacfb2ce882b90756caec8685165aad72357105870f79265b2446883eb  brotector/index.html
a01b9aec64a609696d5ce3c4c52d53160075d035acc732589d075b1abe8d0d06  brotector/main.js
63d0e52e44a7cb81314e72058f5a67325cbeb51ed0c61d81e114fd40561b6bdd  brotector/style.css
80f43f364bd973bc03cb5b82de033ce28b2bbb145cb04237632a46ef040a92be  creepjs/creep.js
ebcbc2b5c5f1ed55ed74cca8719247b95a683ef0acd6bf30e4d4aea8f35ba4c3  creepjs/favicon.ico
e59328901b58f9cd77776a282a9de8c01aa57e4ea36b3e94283050807ae28b59  creepjs/index.html
6756a37800b6050c73d799a5099da121b3498d75ed01577d84f3e182e105cbd3  creepjs/style.min.css
1a7737500ce30276b1ac670d8a50403edb64594902f4764ecbb181fb6e84cd49  rebrowser-bot-detector/aba/leaf/index.html
44f9d053ed874ff7b6fbf7b6868b2396885b4b42b9d1f466a109a8a5215c1340  rebrowser-bot-detector/aba/mid/index.html
42564c14aba24beda5f28e18f44fdd9289b69cd46e49655605fac8ea2bcf0087  rebrowser-bot-detector/index.css
7f1a5310db9f9ac5dab0c516fc0472b9dbc740b839038f82ecb19af3a6834048  rebrowser-bot-detector/index.html
cd60904619d05fb6fa9a3f73a748493a50d2ea1d820b492688cf7d75d3a9e0a5  rebrowser-bot-detector/index.js
```

## What the patches change

- **rebrowser-bot-detector**: the `useragent` test reads the latest stable Chrome from a local stub instead of
  `chromiumdash.appspot.com`; the `bypassCsp` test loads its probe script from the other loopback site (which the
  page's CSP must block) instead of `w3schools.com`; Cloudflare Insights is dropped from the page's CSP.
- **CreepJS**: no STUN servers, so its WebRTC test never asks Google's STUN servers for a public address.
- **BotD**: unpatched. It runs on a page of ours that calls `load({ monitoring: false })`, which turns off its
  sampled request to `openfpcdn.io`.
- **Brotector**: unpatched. It is opened with `?crash=false`, so it reports detections instead of crashing the page.
