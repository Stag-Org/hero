# Prerequisites

To get started with Hero, you'll need the following.

### Node.js 20 or newer

Hero needs Node.js 20 or newer, and is tested on Node 26. Install it from the [Node.js site](https://nodejs.org/), then check it from a terminal:

```bash
node --version   # v20 or newer
```

### pnpm

The code examples use [pnpm](https://pnpm.io) to install packages and run scripts. [Install it](https://pnpm.io/installation), then check it with `pnpm --version`.

### A GitHub token for the packages and Chrome

Hero's `@stag-org` packages are published to GitHub Packages, not the public npm registry, so installing them needs a GitHub token with `read:packages` from an account in the Stag-Org organization. Add it to `.npmrc` in your project (or `~/.npmrc`):

```ini
@stag-org:registry=https://npm.pkg.github.com
//npm.pkg.github.com/:_authToken=${GITHUB_TOKEN}
```

Installing Hero also installs its default Chrome, `@stag-org/chrome-158-0`, which downloads Chrome from `ghcr.io/stag-org/chrome-builds`, a container registry visible only to Stag-Org members (a build missing there is fetched from an archived private repository instead). The download uses the first token it finds among `CHROME_VERSIONS_TOKEN`, `GITHUB_PACKAGES_TOKEN`, `GITHUB_TOKEN`, `GH_TOKEN`, `NODE_AUTH_TOKEN` and the `.npmrc` line above. A classic token with `read:packages` works; without one, the Chrome download fails.

To download Chrome from elsewhere, set `CHROME_VERSIONS_DOWNLOAD_URL` to a mirror that serves `<version>/chrome_<version>_<os>.tar.gz`, or `CHROME_BUILDS_IMAGE` to another registry repository, or `CHROME_VERSIONS_REPO` to an `owner/repo` whose releases hold the files. `CHROME_BUILDS_SOURCE=registry` or `releases` uses only that source.

### A supported machine

Hero runs on macOS and Linux. Windows is not supported as the machine Hero runs on (see [the decision](../decisions/windows-hosts.md)); sessions can still emulate Windows devices.
