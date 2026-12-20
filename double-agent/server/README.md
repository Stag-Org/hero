# Running the DoubleAgent collect server

The data workflows (Profiles, Profile:DOM) send real Chrome browsers on BrowserStack to this server. It records
what a website can see of them, and the browser profiles and emulator data are built from that. This folder
sets the server up, deploys it and checks it. Tracking issue: [#3](https://github.com/Stag-Org/hero/issues/3).

| File | What it does |
|---|---|
| `provision.sh` | Run once as root on a fresh Ubuntu 24.04 machine: packages, Node 24, pm2, firewall, `.env`, `~/.npmrc`, certificates and their renewal. Safe to run again. |
| `check.sh` | Tests the server from outside: DNS, port 3000, the plugin ports, and a certificate that verifies for each name. |
| `env.template` | What `~/double-agent/.env` on the server holds. |
| `aws-github-role.sh` | One-time AWS setup that lets the DA Server workflow start and stop the server's EC2 instance. |
| [`../../.github/workflows/double-agent-server.yml`](../../.github/workflows/double-agent-server.yml) | DA Server: starts, stops or reports the server's EC2 instance, from GitHub Actions. |
| [`../../.github/workflows/double-agent-rsync.yml`](../../.github/workflows/double-agent-rsync.yml) | Deploys: copies `double-agent/` to the server, rebuilds it and restarts it under pm2 as `da`, then runs the check. |
| [`../../.github/workflows/double-agent-check.yml`](../../.github/workflows/double-agent-check.yml) | Runs `check.sh` by hand, or after each deploy. |

Profiles can be collected with BrowserStack (the Profiles and Profile:DOM workflows) or, more cheaply, on
machines you control: see [`browser-profiler/self-hosted/README.md`](../../browser-profiler/self-hosted/README.md).

## What the server needs

- **A Linux VM with root.** The TCP plugin captures the client's SYN with `tcpdump` (window, TTL, option order,
  MSS and window scale, over IPv4 and IPv6), and falls back to `pcap` (window and TTL only, IPv4) when tcpdump is
  missing. 2 vCPU and 4 GB is enough to start.
- **Node 24.** The `pcap` module doesn't compile on Node 26. It is an optional dependency, so a failed compile
  doesn't stop `pnpm install`; the deploy checks that it loads.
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
  session starts its plugin servers here; check with `check.sh`). 443 is opened too but not used today. UDP 3478
  is the WebRTC plugin's STUN server (`STUN_PORT`): without it the plugin still runs, but can't compare the
  address it saw with the page's candidates. `provision.sh` sets up `ufw`; open the same ports in the cloud provider's firewall if it has one.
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

## Starting and stopping the server

The server is an EC2 instance that is stopped when nobody is collecting, so it costs nothing in between.
DoubleAgent starts on boot under pm2, and the host names keep pointing at it (Elastic IP). The **DA Server**
workflow starts, stops or reports the instance, so neither a person nor a Claude session needs an AWS login:

- **Start:** run DA Server with action `start`. It starts the instance, waits until collect-controller answers
  on port 3000 (about 1 to 2 minutes), then runs the DA Check smoke test.
- **Stop:** run DA Server with action `stop`. It waits until the instance has stopped.
- **Status:** run DA Server with action `status` (the default). The run's summary says whether it is running.

From a terminal or a Claude session, which can't open the Actions tab:

```bash
gh workflow run double-agent-server.yml --repo Stag-Org/hero --ref main -f action=start
# or, where only the REST API is available:
gh api -X POST repos/Stag-Org/hero/actions/workflows/double-agent-server.yml/dispatches -f ref=main -f 'inputs[action]=start'
```

DA Server shares its concurrency group with Rsync, so a stop waits for a deploy that is running, and a deploy
waits for a start. GitHub keeps only one waiting run per group and cancels the older one when a third arrives,
so dispatch start, deploy and stop one after another, each when the previous run has finished. Start the
server only when it is needed, and stop it afterwards.

### One-time setup

The workflow signs in to AWS with GitHub's OIDC token, so no AWS keys are stored anywhere. In AWS it needs an
IAM role that trusts runs of this repository's `main` branch and may only start, stop and describe the server's
instance. `aws-github-role.sh` creates it, and GitHub's OIDC identity provider if the account doesn't have one
yet. Run it once with an AWS login that can manage IAM, from a checkout of this repository:

```bash
double-agent/server/aws-github-role.sh
```

It finds the instance by its `Name` tag (`hero-double-agent`; set `DA_INSTANCE=<id>` to skip the lookup) in
the AWS CLI's region (set `AWS_REGION` otherwise). Running it again updates the role. If the GitHub CLI is
signed in, it also stores the settings below in the repository; otherwise it prints them to add by hand:

| Kind | Name | Value |
|---|---|---|
| Secret | `DA_AWS_ROLE_ARN` | the role's ARN |
| Secret | `DA_INSTANCE_ID` | the instance id |
| Variable | `DA_AWS_REGION` | the instance's region |

The role ARN and instance id are secrets, not variables, so GitHub masks them in this public repository's logs.
The workflow masks `DA_MAIN_DOMAIN` in its own log too.

If the run fails at "Configure AWS Credentials" with "Not authorized to perform sts:AssumeRoleWithWebIdentity",
the run wasn't on `main`, or the token's subject isn't one the role accepts. The role accepts
`repo:Stag-Org/hero:ref:refs/heads/main` and, when the script could look up the ids with the GitHub CLI, the
immutable form `repo:Stag-Org@<owner id>/hero@<repo id>:ref:refs/heads/main`. This repository uses the
immutable form (Settings → Actions → OIDC), so run the script with `gh` signed in. A custom subject template
needs the trust policy edited to match. If starting fails with a KMS error, the instance's disk is encrypted
with a customer-managed key, and the role also needs `kms:CreateGrant` on that key.

## Day to day

- **Redeploy:** start the server if it is stopped (above), then run the Rsync workflow (it also runs on each published release), or `REMOTE=<ip> DA_SSH_KEY=da_deploy ./deploy.sh`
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
