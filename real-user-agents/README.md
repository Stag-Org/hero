# Real User Agents

Real User Agents is a library Hero uses. It sources real user agent strings from BrowserStack browsers, Chromium source control, and Statcounter statistics so that current, popular user agent strings can be generated for automation software.

## Updating

The update commands require a built monorepo checkout with development dependencies. Run them in the source `real-user-agents` directory. The published package omits these maintenance commands.

1. Update Browserstack UserAgent Strings
   - `$ pnpm run update:agents`
2. Manually update Browser and OS Information with versions pushed out (used in Scraper Report):
   - data/manual/browserReleaseDates.json
   - data/manual/osReleaseDates.json (updated by `scripts/importOsVersions.js`)
   - data/manual/browserDescriptions.json
   - data/manual/osDescriptions.json
   - data/os-mappings/macOsVersionAliasMap.json - any mappings of versions to "rollups"
   - data/os-mappings/macNameToVersionMap.json - any mappings of versions to "rollups"
   - data/os-mappings/windowsToWindowsVersionMap.json - any mappings of windows versions
3. Update Data
   - `$ pnpm run update`

## Installation

```shell script
pnpm add @stag-org/real-user-agents
```

## Contributing

Contributions are welcome.

## License

[MIT](LICENSE)
