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

The image builds for amd64 and arm64 (Apple silicon, Graviton), each natively. On arm64 it needs
`@stag-org/chrome-158-0` 8127.109.1 or later, the first with arm64 Linux Chrome 158; earlier versions
stop the build when they install Chrome.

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

## Hero Core as a service

The `server` target runs Hero Core behind a [`CoreServer`](../core/lib/CoreServer.ts), so scripts
outside the container can use it (#153). **To run the service, see
[Docker Service](../docs/advanced-concepts/docker-service.md)**: starting it, its variables, the
token, updating and troubleshooting. This section is about the image itself.

| File                                                                                    | Purpose                                                                        |
| --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| [`Dockerfile`](./Dockerfile), `server` target                                           | Builds the image.                                                              |
| [`install-hero.sh`](./install-hero.sh)                                                  | Installs the published Hero packages and Chrome, during the build.             |
| [`server.js`](./server.js)                                                              | The container's program: `CoreServer` on port 1818, JSON log lines, clean stop. |
| [`healthcheck.js`](./healthcheck.js)                                                    | Docker's `HEALTHCHECK`: opens a WebSocket with the token.                      |
| [`hero-service.sh`](./hero-service.sh)                                                  | The `hero-service` command: runs the published image on a developer's machine. |
| [`check-service.sh`](./check-service.sh), [`check-client.js`](./check-client.js)        | Check an image.                                                                |
| [`check-cli.sh`](./check-cli.sh)                                                        | Checks the `hero-service` command, with a registry on the same machine.        |
| [`core-service-image.yml`](../.github/workflows/core-service-image.yml)                 | The workflow that builds, checks and publishes it.                             |

### Build it

```bash
docker build -f docker/Dockerfile --secret id=npmrc,src=$HOME/.npmrc --target server \
  --build-arg HERO_VERSION=<version> -t hero-core-service .
HERO_CORE_IMAGE=hero-core-service docker/hero-service.sh start   # run it, if there is no hero-core container yet
```

It installs a published version of Hero (`latest` without the build argument), not this checkout's
code.

### Check it

`docker/check-service.sh <image>` checks that an image refuses to start without a token, turns away
clients without one, serves a page to a client in `displayMode: 'virtual'`, and stops on SIGTERM with
no Chrome or Xvfb left behind. `docker/check-cli.sh <image>` checks every `hero-service` command with
it; it's meant for CI, and stops if the machine already has a `hero-core` container.

### Publish it

The "Core Service Image" workflow builds and checks the image for amd64 and arm64 on pull requests
that change it. Each release publishes it as `ghcr.io/stag-org/hero-core-service:<version>`, with
`latest` for the newest version. To publish a version again, or to pick up new Ubuntu, Node.js and
Chrome patches between releases, start the workflow by hand with `publish` checked:

```bash
gh workflow run core-service-image.yml --ref main -f version=latest -f publish=true
```

The image contains the private Chrome build, so its package must never be public; the workflow fails
if it is.

## GPU

Not tested yet; see the GPU section of
[Display Modes](../docs/advanced-concepts/display-modes.md#gpu).
