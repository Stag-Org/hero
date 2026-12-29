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

The `server` target runs Hero Core behind a [`CoreServer`](../core/lib/CoreServer.ts), so scripts on
other machines can use it (#153):

```bash
docker build -f docker/Dockerfile --secret id=npmrc,src=$HOME/.npmrc --target server -t hero-core-service .
docker run --rm --init --shm-size=2g -p 1818:1818 -e HERO_CORE_AUTH_TOKEN="$(openssl rand -base64 33)" hero-core-service
```

| Variable                    | Meaning                                                                                               |
| --------------------------- | ----------------------------------------------------------------------------------------------------- |
| `HERO_CORE_AUTH_TOKEN`      | Required, 32 characters or more. Clients send it as `Authorization: Bearer`; without it they get 401. |
| `HERO_CORE_HOST`            | Address to listen on. Default `0.0.0.0`.                                                              |
| `HERO_CORE_PORT`            | Port. Default `1818`.                                                                                 |
| `HERO_CORE_ALLOWED_ORIGINS` | Comma-separated browser origins allowed to connect. Default none, so web pages can't.                 |
| `ULX_DISPLAY_MODE`          | `virtual` (the image's default: headed Chrome on Xvfb) or `headless`.                                 |

- It logs JSON lines to stdout: `started`, `stats` (connections and open sessions, every minute),
  `stopping` and `stopped`, or `refused-to-start` when the token is missing or short.
- On SIGTERM (`docker stop`) it closes the server, then shuts Core and its browsers down.
- Plain HTTP gets `426`. A load balancer's health check can treat that as healthy; Docker's own
  `HEALTHCHECK` runs `healthcheck.js`, which opens a WebSocket with the token.
- Clients connect with `connectionToCore: { host: 'core.example.com:1818', authToken }`, or with no
  options when `HERO_CORE_HOST` and `HERO_CORE_AUTH_TOKEN` are set.
- Put TLS in front (a load balancer or a reverse proxy) before it leaves a private network: the
  server itself speaks plain `ws://`.

### Quick start

[`hero-core.sh`](./hero-core.sh) runs the published image on your machine (Stag-Org members only, see
below):

```bash
docker/hero-core.sh                  # start it, wait until it's ready, and open a test page
eval "$(docker/hero-core.sh env)"    # in each terminal you run scripts from
node my-script.js                    # new Hero() needs no options
docker/hero-core.sh stop             # start brings it back with the same token
```

It also has `status`, `logs`, `update` (the newest image, with the same token) and `remove`. The
runbook below has the Docker commands behind it.

### The published image

Each release publishes the image for amd64 and arm64 as `ghcr.io/stag-org/hero-core-service:<version>`,
with `latest` for the newest version (the "Core Service Image" workflow, which also builds and checks
the image on pull requests that change it). It is visible only inside Stag-Org, because it contains
the private Chrome build, so log in with a token that has `read:packages`:

```bash
echo "$GITHUB_TOKEN" | docker login ghcr.io --username <your GitHub name> --password-stdin
docker pull ghcr.io/stag-org/hero-core-service:latest
```

Use that name in place of `hero-core-service` in the commands here. To publish a version that has no
image, start the workflow by hand with that version and `publish` checked.

`docker/check-service.sh <image>` checks an image: that it refuses to start without a token, turns
away clients without one, serves a page to a client in `displayMode: 'virtual'`, and stops on SIGTERM
with no Chrome or Xvfb left behind.

### Runbook

The service is for development and testing: run it while scripts use it, and stop it after. Keep the
token in your shell's secrets (not in a file in the repository), for example:

```bash
export HERO_CORE_AUTH_TOKEN="$(openssl rand -base64 33)"
```

- **Start it when it's needed.** `-p 127.0.0.1:1818:1818` keeps it on the machine itself; publish
  it on another address only on a private network or behind TLS.

  ```bash
  docker run -d --name hero-core --init --shm-size=2g -p 127.0.0.1:1818:1818 \
    -e HERO_CORE_AUTH_TOKEN="$HERO_CORE_AUTH_TOKEN" hero-core-service
  docker inspect --format '{{.State.Health.Status}}' hero-core   # "healthy" once Core answers
  ```

  Clients on that machine then need only `HERO_CORE_HOST=localhost:1818` and the same
  `HERO_CORE_AUTH_TOKEN`.

- **Stop it when you're done.** `docker stop hero-core` sends SIGTERM: the server closes, Core shuts
  its browsers down, and the container exits. Open sessions end with the server. To start it again
  with the same token, run `docker start hero-core`; to remove it, `docker rm hero-core`.
- **Read the logs.** `docker logs -f hero-core` shows the JSON lines (`started`, `stats` every
  minute, `stopping`, `stopped`). `refused-to-start` means the token is missing or shorter than 32
  characters. A client that gets 401 sends the wrong token; one that gets 426 spoke plain HTTP.
- **Rotate the token.** Make a new one, then restart the container with it. Clients with the old one
  get 401 until they have the new one.

  ```bash
  export HERO_CORE_AUTH_TOKEN="$(openssl rand -base64 33)"
  docker rm -f hero-core
  docker run -d --name hero-core --init --shm-size=2g -p 127.0.0.1:1818:1818 \
    -e HERO_CORE_AUTH_TOKEN="$HERO_CORE_AUTH_TOKEN" hero-core-service
  ```

- **Deploy a new Hero version.** Pull that version's image (above), or build it, and replace the container.
  Clients should use the same Hero version as the server.

  ```bash
  docker build -f docker/Dockerfile --secret id=npmrc,src=$HOME/.npmrc --target server \
    --build-arg HERO_VERSION=<version> -t hero-core-service:<version> -t hero-core-service .
  docker rm -f hero-core   # then start it again as above
  ```

- **If Chrome crashes or pages go blank**, check that the container has `--shm-size=2g` (Docker's
  default 64 MB `/dev/shm` is too small for Chrome) and enough memory (about 1 GB per open session).

## GPU

Not tested yet; see the GPU section of
[Display Modes](../docs/advanced-concepts/display-modes.md#gpu).
