# Docker Service

The Hero Core service image runs [Hero Core](./client-vs-core.md) and Chrome in a Docker container, so your scripts need only the `@stag-org/hero` client: no Chrome, fonts or virtual display on the machine that runs them. Use it for development and testing: start it when scripts need it, and stop it after.

The image is `ghcr.io/stag-org/hero-core-service`, for amd64 and arm64 (Apple silicon, Graviton). It contains Stag-Org's private Chrome build, so only members of Stag-Org can pull it.

## Where the parts are

```mermaid
flowchart LR
  subgraph repo["Stag-Org/hero"]
    files["docker/<br/>Dockerfile, server.js,<br/>healthcheck.js"]
    wf["Core Service Image<br/>workflow"]
  end
  subgraph github["GitHub, Stag-Org only"]
    pkgs[["GitHub Packages<br/>@stag-org/*"]]
    builds[["ghcr.io/stag-org/<br/>chrome-builds"]]
    image[["ghcr.io/stag-org/<br/>hero-core-service"]]
  end
  subgraph machine["Your machine"]
    script["Your script<br/>@stag-org/hero"]
    subgraph container["Container hero-core"]
      server["CoreServer<br/>port 1818"]
      core["Hero Core"]
      chrome["Chrome on Xvfb"]
      server --> core --> chrome
    end
  end
  site[("Website")]

  files --> wf
  pkgs --> wf
  builds --> wf
  wf -- "publishes" --> image
  image -- "docker pull" --> container
  script -- "WebSocket and token<br/>localhost:1818" --> server
  chrome --> site
```

| Part | Where it is | What it does |
| --- | --- | --- |
| Image | `ghcr.io/stag-org/hero-core-service` | One tag per Hero version, and `latest`. Visible only inside Stag-Org. |
| Container | `hero-core`, on the machine that runs Docker | Runs `CoreServer`, Hero Core, Chrome and Xvfb. Its settings hold the token. |
| [`docker/hero-core.sh`](../../docker/hero-core.sh) | This repository | Starts, stops and updates the container. |
| [`docker/Dockerfile`](../../docker/Dockerfile), `server` target | This repository | Builds the image from the published `@stag-org` packages. |
| [`docker/server.js`](../../docker/server.js) | This repository, and `/home/hero/app` in the image | The container's program: reads the variables below and starts `CoreServer`. |
| [`docker/healthcheck.js`](../../docker/healthcheck.js) | This repository, and `/home/hero/app` in the image | Docker's health check: connects with the token. |
| [`docker/check-service.sh`](../../docker/check-service.sh) | This repository | Checks an image before it's published. |
| [Core Service Image](../../.github/workflows/core-service-image.yml) workflow | GitHub Actions | Builds, checks and publishes the image. The Release workflow runs it for each version. |
| Client | Your script's process | `@stag-org/hero`, the same version as the image. |

To build, check or publish the image, see [docker/README.md](../../docker/README.md).

## Before you start

- Docker is running. The image takes about 2.6 GB of disk in Docker Desktop, which keeps both the compressed download and the unpacked files; allow about 1 GB of memory for each open session.
- A GitHub account in Stag-Org. The script logs in to the registry with the [GitHub CLI](https://cli.github.com) if it has to, and that login needs the `read:packages` scope. To log in yourself:

```bash
echo "$GITHUB_TOKEN" | docker login ghcr.io --username <your GitHub name> --password-stdin
```

## Start it

From a checkout of this repository:

```bash
docker/hero-core.sh
```

The first time, it pulls the image and creates a container with a random token. It then waits until Core answers and has a client open a test page.

In each terminal you run scripts from, set the address and token:

```bash
eval "$(docker/hero-core.sh env)"
node my-script.js
```

The script needs no connection options:

```js
import Hero from '@stag-org/hero';

const hero = new Hero(); // reads HERO_CORE_HOST and HERO_CORE_AUTH_TOKEN
await hero.goto('https://example.org');
console.log(await hero.document.title);
await hero.close();
```

You can also pass them in code, as `connectionToCore: { host: 'localhost:1818', authToken }`.

## Commands

| Command | What it does |
| --- | --- |
| `docker/hero-core.sh` or `start` | Starts the service, or checks the one that's running. |
| `docker/hero-core.sh env` | Prints `HERO_CORE_HOST` and `HERO_CORE_AUTH_TOKEN` for `eval`. |
| `docker/hero-core.sh status` | Says whether it runs, and on which port. |
| `docker/hero-core.sh logs` | Follows its logs. |
| `docker/hero-core.sh stop` | Stops it. Open sessions end. `start` brings it back with the same token. |
| `docker/hero-core.sh update` | Pulls the newest image and replaces the container, keeping its token and port. |
| `docker/hero-core.sh remove` | Deletes the container and its token. The image stays. |

The script reads these when it creates the container:

| Variable | Default |
| --- | --- |
| `HERO_CORE_AUTH_TOKEN` | A new random token |
| `HERO_CORE_PORT` | `1818`, the port on this machine |
| `HERO_CORE_IMAGE` | `ghcr.io/stag-org/hero-core-service:latest` |

Sessions Core records are stored in the container, so `update` and `remove` delete them.

## Keep it up to date

Each Hero release publishes an image with that version. To use it, run `docker/hero-core.sh update`, and install the same version of `@stag-org/hero` in your scripts. Changes merged to `main` reach the image with the next release.

## Run it with Docker directly

Without a checkout, or to set more than the script does:

```bash
export HERO_CORE_AUTH_TOKEN="$(openssl rand -hex 32)"
docker run -d --name hero-core --init --shm-size=2g -p 127.0.0.1:1818:1818 \
  -e HERO_CORE_AUTH_TOKEN ghcr.io/stag-org/hero-core-service:latest
docker inspect --format '{{.State.Health.Status}}' hero-core   # "healthy" once Core answers
export HERO_CORE_HOST=localhost:1818
```

`hero-core.sh` works with this container too. The container reads these variables:

| Variable | Meaning |
| --- | --- |
| `HERO_CORE_AUTH_TOKEN` | Required, 32 characters or more. Clients send it as `Authorization: Bearer`. |
| `HERO_CORE_HOST` | Address to listen on in the container. Default `0.0.0.0`. |
| `HERO_CORE_PORT` | Port to listen on in the container. Default `1818`. |
| `HERO_CORE_ALLOWED_ORIGINS` | Comma-separated browser origins allowed to connect. Default none, so web pages can't. |
| `ULX_DISPLAY_MODE` | `virtual` (the image's default: headed Chrome on Xvfb) or `headless`. See [Display Modes](./display-modes.md). |

Core's [operator switches](../overview/configuration.md#operator-switches) are variables too, for example `-e ULX_ALLOW_CLIENT_LAUNCH_OPTIONS=true`. `hero-core.sh` doesn't set them, and its `update` creates a container without them.

### Change the token

Remove the container and create it again. Clients with the old token get 401.

```bash
docker/hero-core.sh remove
env -u HERO_CORE_AUTH_TOKEN docker/hero-core.sh start   # a new random token
eval "$(docker/hero-core.sh env)"
```

## Use it from another machine

`-p 127.0.0.1:1818:1818` keeps the service on its own machine, and `hero-core.sh` always does this. The server speaks plain `ws://`, so the token travels unencrypted. For other machines, put TLS in front (see [Deployment](./deployment.md#secure-deployment-via-nginx-ssl-and-basic-auth)), or publish the port only on a private network.

## Troubleshooting

- **The pull is denied.** Log in with an account in Stag-Org and a token that has `read:packages`. For the GitHub CLI: `gh auth refresh --scopes read:packages`.
- **Core refuses to start.** `docker logs hero-core` shows `refused-to-start` when the token is missing or shorter than 32 characters.
- **A client gets 401.** It sends the wrong token: run `eval "$(docker/hero-core.sh env)"` in that terminal. **426** means it spoke plain HTTP.
- **A site on your own machine doesn't open.** Chrome runs in the container, where `localhost` is the container. With Docker Desktop, use `http://host.docker.internal:<port>`. On Linux, create the container with `--add-host=host.docker.internal:host-gateway` to use that name.
- **Chrome crashes or pages stay blank.** Check that the container has `--shm-size=2g` (Docker's default 64 MB is too small for Chrome) and enough memory.
- **The port is taken.** Create the container on another: `HERO_CORE_PORT=1819 docker/hero-core.sh`.

The logs are JSON lines: `started`, `stats` (connections and open sessions, every minute), `stopping` and `stopped`.
