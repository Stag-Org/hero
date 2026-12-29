# Cloud

_Status, December 2026: part 1's Docker route is built (see [Docker Service](../advanced-concepts/docker-service.md)).
The AWS hosting is on hold, and part 2 is a proposal._

Before the fork, Hero relied on a Cloud service (`@ulixee/cloud`) to run Hero Core as a service. This fork no
longer uses it. This document covers two possible replacements:

1. A small, development-only Core service: what this fork needs now.
2. A rebuild of the commercial platform that Cloud was part of, if Stag-Org ever wants one.

## Where things stand

`@ulixee/cloud` lives in the upstream platform monorepo (`ulixee/platform`),
next to Datastore, Desktop, the CLI and Stream. It's MIT-licensed. Its last release,
2.0.0-alpha.34, came out in September 2025, and the repository hasn't changed since. It depends on
nine upstream packages, including the upstream `@ulixee/hero-core` 2.0.0-alpha.34.

That makes it unusable with this fork. A Cloud registers its Core for alpha.34, so a
`@stag-org/hero` client (alpha.37 or later) doesn't accept it. Even a forced connection would have a
Stag-Org client driving the older upstream Core, which [MIGRATING.md](../../MIGRATING.md) warns against.

### What this repository used Cloud for

- **Finding a Core.** `new Hero()` with no `host` looks up a Core for its version in the upstream hosts
  file (`<data dir>/ulixee/hosts/<version>.json`, read by `UlixeeHostsConfig` in
  `commons/config/hosts.ts`). Only the Cloud ever wrote that file.
- **Error messages.** When no Core was found, the client told users to install or start
  `@ulixee/cloud` (`client/connections/ConnectionFactory.ts`).
- **Desktop.** The hosts file recorded the Cloud's module path, so the upstream Desktop app could restart it.
- **Launch errors.** Core reported that the Cloud failed to launch Chrome.
- **Docs and examples.** The introduction and deployment guides, and the `examples/` scripts,
  assumed a running Cloud.

These are now no-ops with comments explaining what was there. The client no longer looks for
`@ulixee/cloud` or recommends it, but still reads the hosts file. The errors point to `CoreServer`
and `@stag-org/hero-playground`. The examples are still broken without Cloud: `new Hero()` with no
host finds no Core, and `examples/server.ts` starts a `CoreServer` without registering it.

## 1. A development-only Core service

> **Status (December 2026):** the Docker route is done: the `server` target of `docker/Dockerfile`,
> clients that read `HERO_CORE_HOST` and `HERO_CORE_AUTH_TOKEN`, `hero-core start` for a local Core,
> `docker/hero-core.sh` to run the service, and an image each release
> publishes to `ghcr.io/stag-org/hero-core-service`. Hosting it on AWS is on hold;
> if it is wanted, the machine starts only when used and stops itself when idle, with no load
> balancer (clients reach it through AWS Session Manager port forwarding). Tracked in issue #153.

### What we already have

- **`CoreServer`** (exported by `@stag-org/hero-core`) serves a Hero Core over WebSockets. It
  requires a shared `authToken` from every client and refuses web page origins it doesn't allow. It
  limits message size and listens on `127.0.0.1` unless told otherwise. Clients connect with
  `connectionToCore: { host, authToken }`. This is the part of Cloud that testing needs.
- **`docker/Dockerfile`** installs Hero with pnpm (Node 26, pnpm 12) and runs headed Chrome on a
  virtual display as a non-root user. It has been checked end to end on amd64.
- **`examples/server.ts`** is a minimal `CoreServer` script.

### Proposal

Package these as a Core service for development and testing, run privately on AWS.

**Image.** Extend the Dockerfile with a server entry point modelled on `examples/server.ts`:

- `HERO_CORE_AUTH_TOKEN` is required; the server refuses to start without it.
- It listens on `0.0.0.0:1818` inside the container.
- `HERO_CORE_ALLOWED_ORIGINS` is optional.
- It logs to stdout, for CloudWatch.
- A health check opens a WebSocket with the token.
- Publish to a private registry (Amazon ECR, or GitHub Container Registry under Stag-Org).

**Machine.** One EC2 instance, x86-64 or Graviton (arm64): Stag-Org/chrome-versions has arm64 Linux
builds from Chrome 156, and `@stag-org/chrome-app` 1.2.0 and later picks them. For Chrome 158 that
takes `@stag-org/chrome-158-0` 8127.109.1 or later. A `c7i.xlarge` (4 vCPU, 8 GB) runs several
Chrome sessions at once. Run the container with Docker and a systemd unit, or on ECS with Fargate.
The single instance can be stopped outside working hours.

**Access.**

- A security group that admits only Stag-Org's office IPs, VPN or CI runners.
- TLS in front, because the token travels with each connection. Use an Application Load Balancer
  with an ACM certificate, or Caddy on the instance. Clients then use `wss://`.
- The token lives in AWS Secrets Manager or SSM Parameter Store, and is rotated by replacing it and
  restarting.
- Never expose port 1818 without TLS.

**Build-time token.** Until the packages are on npmjs.com (part B of the pnpm and public packages
work), the image build needs a GitHub Packages read token. It's passed as a build secret, as the
Dockerfile already does.

**Clients.** Scripts and tests connect explicitly:

```js
const hero = new Hero({
  connectionToCore: {
    host: 'wss://hero-core.dev.example',
    authToken: process.env.HERO_CORE_AUTH_TOKEN,
  },
});
```

Two small additions would make this feel like Cloud did:

1. **Environment defaults in the client.** When `connectionToCore` isn't given, read
   `HERO_CORE_HOST` and `HERO_CORE_AUTH_TOKEN`. Existing scripts, the examples and the end-to-end
   tests would then run against the service without code changes.
2. **Local registration.** A `hero-core start` command (in `@stag-org/hero-core`) that starts a
   `CoreServer` on localhost and writes the hosts file entry, as Cloud did. `new Hero()` would find
   it with no options. The hosts file has no field for the token, so either add one (the file is
   per user, under the data directory) or let localhost-only servers skip the token.

### What it gives us

- Hero tested against a remote Core, as production users run it. That covers WebSocket transport,
  reconnection, session resume, and the Linux Chrome under a virtual display.
- A shared environment where several developers or CI jobs run scripts without installing Chrome.
- Working `examples/`, the introduction guide, and the remote-Core part of `docs/advanced-concepts/deployment.md`.

### Work and open questions

- About two to three days:
  - the server entry point and health check;
  - the image and registry;
  - the AWS setup, preferably as code (Terraform, or a CloudFormation template in `docker/aws/`);
  - the client environment defaults;
  - updated docs.
- Who owns the AWS account and the running cost.
- Whether CI's end-to-end jobs should use it (faster, shared) or keep starting Core locally (isolated).
- Whether `hero-core start` belongs in this repository or in a separate tools package.

## 2. Recreating the upstream platform

Cloud was the hosting layer of a larger commercial idea: turn scrapers into data APIs that anyone
could query and pay for per query.

### What the platform contains

| Part                          | What it does                                                                                                                                                                                                                            |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Cloud node** (`cloud/main`) | Serves Hero Core, Datastore Core and Desktop Core on one port; routes connections to the right Core (`CoreRouter`). Has a CLI and a Docker image.                                                                                       |
| **Datastore**                 | A deployable "database" packaging scrapers. _Extractors_ are scraper functions with typed input and output. _Crawlers_ cache scrape results. _Tables_ hold static or cached data. Queried by API, SQL, or the PostgreSQL wire protocol. |
| **Packager and deployment**   | Bundles a Datastore and uploads it to a Cloud, which versions and hosts it.                                                                                                                                                             |
| **Clustering**                | A node registry and tracker for a horizontal cluster, plus "hosted services" on a private port: Datastore registry, stats tracker, storage engine, replay registry.                                                                     |
| **Identities**                | Key pairs (bech32) for nodes and administrators; admin allow-lists per Cloud and per Datastore.                                                                                                                                         |
| **Payments**                  | Per-query pricing in "microgons" of Argon, the upstream project's own cryptocurrency, through a "localchain" wallet, notaries and a payment processor. Cloud operators add a per-query hosting fee.                                                   |
| **Desktop**                   | An Electron app for developers: ChromeAlive! (step through a live Hero session), session replay, a Datastore viewer and error troubleshooting.                                                                                          |
| **Stream**                    | Query and compose Datastores running on any machine.                                                                                                                                                                                    |

### Options

**A. Fork the upstream platform (`ulixee/platform`).** Rename it to `@stag-org`, then move it onto this fork's Hero. That
means migrating it to pnpm and Node 26, updating its Hero integration for everything this fork
changed (the isolated JavaScript world, `CoreServer`, the stricter session rules, the new emulation
data), and publishing about twenty more packages. The payment system depends on Argon, a
separate blockchain project, which would have to be kept running, replaced or removed. Desktop is a
separate Electron app with its own release pipeline. This gives the most features fastest on paper,
but brings a large, dormant codebase whose design reflects the upstream business model. Rough cost:
several engineer-months to get it working, then ongoing upkeep.

**B. Build a smaller platform on standard services.** Keep the ideas worth having and drop the
rest:

- **Hosting:** the Core service from part 1, scaled out behind a load balancer (ECS or Kubernetes),
  with one session per connection so any node can serve any client.
- **Deployable scrapers:** a light "job" format: a script plus a typed input and output schema,
  using Zod or JSON Schema. Run it on demand or on a schedule, with results in Postgres or S3.
  Datastore's extractor and crawler model is a good reference, without the SQL engine.
- **Access and billing:** API keys and usage metering (API Gateway usage plans, or Stripe metered
  billing) instead of a cryptocurrency.
- **Developer tooling:** this fork's TimeTravel and session replay, served as a web viewer, instead
  of an Electron app.

This takes longer to reach feature parity, but each part is ordinary, well-supported
infrastructure. It grows in steps, starting from part 1. Rough cost: a usable first version (hosted
jobs, keys, metering) in four to eight weeks; more as needs appear.

**C. Don't rebuild it.** Offer `CoreServer` and the Docker image as the supported way to run Hero
remotely, and let users host it themselves. This is the current position, and costs nothing beyond
part 1.

### Recommendation

Do part 1 now; it's needed to test the fork properly. Treat part 2 as a product decision, not an
engineering one. If Stag-Org wants a hosted offering, option B is the better route: it builds on
part 1, avoids inheriting Argon and Desktop, and matches how Stag-Org already runs things (GitHub
Actions, Docker, AWS). Use the upstream code as a design reference, and copy pieces under its MIT
licence where they fit, rather than forking the whole platform.

### Decisions needed for part 2

- Is a hosted Hero service, or paid data APIs, a product Stag-Org wants to offer, and to whom?
- Which upstream features matter: hosted runs, scheduled crawls, a query language, replay for
  customers, payments?
- Who operates it: on-call, abuse handling (a public scraping service attracts misuse), and the
  legal position on the data it collects.
