# Ad blocker plugin

Opt-in ad and tracker blocking for Hero sessions. Core registers this plugin by default; it stays inactive (and
loads no filter engine) until a session sets `blockAds`.

```js
const hero = new Hero({ blockAds: true });
// or choose lists and exempt URLs a job needs
const hero = new Hero({ blockAds: { lists: ['easylist'], allow: ['cdn.example.com/player.js'] } });
```

Lists are not shipped in the package. Download them where Core runs, before the first session that blocks ads:

```bash
pnpm add @stag-org/ad-blocker-plugin  # expose the CLI in the project running Core
pnpm exec hero-ad-blocker update                    # EasyList and EasyPrivacy into $ULX_DATA_DIR/ad-blocker
pnpm exec hero-ad-blocker update --data-dir /data easylist https://example.com/my-list.txt
```

See [Configuration: Block Ads](../../docs/overview/configuration.md#block-ads) for what a page can notice.
