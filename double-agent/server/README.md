# Running the DoubleAgent collect server

The data workflows (Profiles, Profile:DOM) send real Chrome browsers on BrowserStack to this server. It records
what a website can see of them, and the browser profiles and emulator data are built from that. This folder
sets the server up, deploys it and checks it. Tracking issue: [#3](https://github.com/Stag-Org/hero/issues/3).

| File | What it does |
|---|---|
| `provision.sh` | Run once as root on a fresh Ubuntu 24.04 machine: packages, Node 24, pm2, firewall, `.env`, `~/.npmrc`, certificates and their renewal. Safe to run again. |
| `check.sh` | Tests the server from outside: DNS, port 3000, the plugin ports, and a certificate that verifies for each name. |
| `env.template` | What `~/double-agent/.env` on the server holds. |
| [`../../.github/workflows/double-agent-rsync.yml`](../../.github/workflows/double-agent-rsync.yml) | Deploys: copies `double-agent/` to the server, rebuilds it and restarts it under pm2 as `da`, then runs the check. |
| [`../../.github/workflows/double-agent-check.yml`](../../.github/workflows/double-agent-check.yml) | Runs `check.sh` by hand, or after each deploy. |

Profiles can be collected with BrowserStack (the Profiles and Profile:DOM workflows) or, more cheaply, on
machines you control: see [`browser-profiler/self-hosted/README.md`](../../browser-profiler/self-hosted/README.md).

## What the server needs

- **A Linux VM with root.** The TCP plugin captures packets with `pcap`. 2 vCPU and 4 GB is enough to start.
- **Node 24.** The `pcap` module doesn't compile on Node 26. It is an optional dependency, so a failed compile
  doesn't stop `yarn`; the deploy checks that it loads.
- **Four host names**, all pointing at the VM:
  - `MAIN_DOMAIN`, for example `da.example.com`
  - `SUB_DOMAIN` = `sub.<MAIN_DOMAIN>` and `TLS_DOMAIN` = `tls.<MAIN_DOMAIN>`
  - `CROSS_DOMAIN`, on a **different registrable domain** (for example `da-external.example.net`), for the
    cross-site cookie and request tests
- **Two Let's Encrypt certificates.** DoubleAgent reads `/etc/letsencrypt/live/<MAIN_DOMAIN>/` and
  `/etc/letsencrypt/live/<TLS_DOMAIN>/` (`collect/servers/Certs.ts`). The main one must also cover the sub and
  cross-site names, because the HTTP servers use it for all three. `provision.sh` issues both with certbot's
  standalone server on port 80. DoubleAgent never listens on 80, so renewals need no downtime; a deploy hook
  restarts `da` afterwards so it loads the new certificates.
- **Open ports:** 22, 80, 3000 (collect-controller, which hands out assignments) and 3001 to 20000 (each test
  session starts its plugin servers here; check with `check.sh`). 443 is opened too but not used today.
  `provision.sh` sets up `ufw`; open the same ports in the EC2 security group (`hero-double-agent`, us-west-2).
- **`~/.npmrc` with a `read:packages` token.** Built on its own, DoubleAgent installs `@stag-org/commons` and
  `@stag-org/real-user-agents` from GitHub Packages.

## Setting it up

1. Create the VM (Ubuntu 24.04) and note its public IPv4 address.
2. Point DNS A records for the four names at it.
3. Copy `provision.sh` over and run it as root:
   ```bash
   scp double-agent/server/provision.sh root@<ip>:~
   ssh root@<ip> 'MAIN_DOMAIN=da.example.com CROSS_DOMAIN=da-external.example.net CERT_EMAIL=ops@example.com ./provision.sh'
   ```
   Without `NPM_TOKEN` set it asks for the GitHub Packages token; use `ssh -t` so it can. If DNS hasn't
   reached the machine yet, it skips the certificates; run it again later.
4. Create a deploy key and let it log in as root:
   ```bash
   ssh-keygen -t ed25519 -N '' -C da-deploy -f da_deploy
   ssh-copy-id -i da_deploy.pub root@<ip>
   ssh-keyscan -t ed25519 <ip> > da_known_hosts
   ```
5. In the repository's **Settings → Secrets and variables → Actions**, add:

   | Kind | Name | Value |
   |---|---|---|
   | Secret | `SSH_KEY` | contents of `da_deploy` (the private key) |
   | Secret | `KNOWN_HOSTS` | contents of `da_known_hosts` |
   | Secret | `PACKAGES_TOKEN` | optional: a `read:packages` token, if the workflow's own `GITHUB_TOKEN` can't read the `@stag-org` packages |
   | Variable | `BROWSERSTACK_PARALLEL` | the BrowserStack plan's parallel sessions (default 5; `1` on the smallest plan) |
   | Variable | `DA_SERVER` | the VM's IP address |
   | Variable | `DA_MAIN_DOMAIN` | `MAIN_DOMAIN` |
   | Variable | `DA_CROSS_DOMAIN` | `CROSS_DOMAIN` |
   | Variable | `DA_COLLECT_CONTROLLER_HOST` | `http://<MAIN_DOMAIN>:3000` |

6. Run the **Rsync** workflow from the Actions tab. It deploys, waits for port 3000 to answer, and runs the check.

## Day to day

- **Redeploy:** run the Rsync workflow (it also runs on each published release), or `REMOTE=<ip> DA_SSH_KEY=da_deploy ./deploy.sh`
  from `double-agent/`. `~/double-agent/.env` on the server is never overwritten.
- **Logs:** `REMOTE=<ip> DA_SSH_KEY=da_deploy ./login.sh`, then `pm2 logs da`.
- **Check:** run the DA Check workflow, or `double-agent/server/check.sh <MAIN_DOMAIN> <CROSS_DOMAIN>`.
- **Certificates:** certbot's systemd timer renews them; `certbot renew --dry-run` on the server tests it.
- **Change a host name:** edit `~/double-agent/.env`, rerun `provision.sh` with the new names to issue
  certificates, redeploy, and update the repository variables.

## Tested so far

`check.sh` was run against a local DoubleAgent (built from this repo, started with `LETSENCRYPT=1` and a
private CA's certificates laid out like Let's Encrypt's). All four names passed, and it failed as expected
when the main certificate left out the cross-site name. Not yet tested: `provision.sh` on a real VM, the
standalone `double-agent/` build against GitHub Packages, and collection from BrowserStack.
