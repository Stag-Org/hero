# Hero in Docker

`Dockerfile` builds an Ubuntu 24.04 image that runs Hero with headed Chrome on a virtual display
(`ULX_DISPLAY_MODE=virtual`, see [Display Modes](../docs/advanced-concepts/display-modes.md)). It
has Xvfb, fonts, the libraries Chrome needs, and Node.js, and it runs `example.js` as the user
`hero`.

## Build and run

The `@stag-org` packages and Chrome come from GitHub Packages, so the build needs an `.npmrc` with a
GitHub token that can read Stag-Org's packages:

```
@stag-org:registry=https://npm.pkg.github.com
//npm.pkg.github.com/:_authToken=<token>
```

The token is passed as a build secret and is not kept in the image.

```bash
docker build -f docker/Dockerfile --secret id=npmrc,src=$HOME/.npmrc -t hero .
docker run --rm hero
docker run --rm hero node example.js https://example.org
```

`example.js` prints the user agent, screen, window, whether WebGL works, and the screenshot size.
`displayMode` needs 2.0.0-alpha.37 or newer (pick one with `--build-arg HERO_VERSION=<version>`).

- **Chrome's sandbox**: Docker's default seccomp profile blocks the namespaces Chrome's sandbox
  needs, so the image sets `ULX_NO_CHROME_SANDBOX=true` and the container is the boundary. To keep
  Chrome's sandbox, start the container with a seccomp profile that allows it and set
  `ULX_NO_CHROME_SANDBOX=false` (checked with `--security-opt seccomp=unconfined`).
- **Your own script**: use the `base` stage (`--target base`) and copy your project into it, or
  replace `example.js`.

## GPU

Not tested yet; see the GPU section of
[Display Modes](../docs/advanced-concepts/display-modes.md#gpu).
