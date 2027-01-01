#!/usr/bin/env node
import '@stag-org/commons/lib/SourceMapSupport';
import UlixeeHostsConfig from '@stag-org/commons/config/hosts';
import ShutdownHandler from '@stag-org/commons/lib/ShutdownHandler';
import { randomBytes } from 'crypto';
import HeroCore, { CoreServer } from '../index';

const { version } = require('../package.json');

const usage = `Usage: hero-core start [--port <port>] [--host <address>]

Starts a Hero Core with a CoreServer and registers it for this machine, so a Hero script
(new Hero() with no connectionToCore) finds it. Stop it with Ctrl+C.

  --port   port to listen on (default 1818)
  --host   address to listen on (default 127.0.0.1, so only this machine can connect)

The token clients need is HERO_CORE_AUTH_TOKEN if set, otherwise a new random one. It's saved with
the address in Hero's hosts file, readable only by this user.

Core's settings are environment variables of this command. Its clients connect over the network,
so these switches (off by default) are the way to allow them more:

  ULX_ALLOW_CLIENT_LAUNCH_OPTIONS=true                   clients choose how Chrome launches
  ULX_ALLOW_ANY_NAVIGATION_SCHEME=true                   tabs open any url scheme, such as file:
  ULX_ALLOW_DYNAMIC_PLUGIN_LOADING=true                  clients load Core plugins by name or path
  ULX_ALLOW_SESSION_DB_DIRECTORY_OUTSIDE_DATA_DIR=true   session databases outside the data directory
  ULX_ALLOW_EXTENSIONS_OUTSIDE_DATA_DIR=true             extensions outside the data directory
  ULX_ALLOW_SESSION_ACCESS_FROM_ANY_CONNECTION=true      any client uses any session, without its token

For example: ULX_NO_CHROME_SANDBOX=true pnpm exec hero-core start. See
docs/overview/configuration.md in the Hero repository.`;

function readArgs(argv: string[]): { port: number; host: string } | null {
  const [command, ...rest] = argv;
  if (command !== 'start') return null;
  const options = { port: 1818, host: '127.0.0.1' };
  for (let i = 0; i < rest.length; i += 2) {
    const [flag, value] = [rest[i], rest[i + 1]];
    if (flag === '--port' && /^\d+$/.test(value ?? '')) options.port = Number(value);
    else if (flag === '--host' && value) options.host = value;
    else return null;
  }
  return options;
}

async function start(): Promise<void> {
  const args = readArgs(process.argv.slice(2));
  if (!args) {
    console.log(usage);
    process.exitCode = 1;
    return;
  }
  const authToken = process.env.HERO_CORE_AUTH_TOKEN ?? randomBytes(32).toString('base64url');

  const core = await HeroCore.start();
  const server = new CoreServer(core, { authToken, ...args });
  const address = await server.listen();
  // A wildcard listen address is not a client destination.
  const localHost = address.replace(/^0\.0\.0\.0:/, '127.0.0.1:').replace(/^\[::\]:/, '[::1]:');
  const hosts = UlixeeHostsConfig.global;
  hosts.setVersionHost(version, localHost, authToken);

  // The CLI owns shutdown order. Stop advertising and accepting clients before
  // closing Core, even when cleanup of an earlier step fails.
  ShutdownHandler.unregister(HeroCore.shutdown);
  ShutdownHandler.register(async () => {
    try {
      if (UlixeeHostsConfig.global.getVersionHostConfig(version)?.authToken === authToken) {
        UlixeeHostsConfig.global.setVersionHost(version, null);
      }
    } finally {
      try {
        await server.close();
      } finally {
        await HeroCore.shutdown();
      }
    }
  });

  console.log(`Hero Core ${version} is listening on ${address}.`);
  console.log(`Hero scripts on this machine connect to it with no options. Stop it with Ctrl+C.`);
}

start().catch(error => {
  console.error(error);
  process.exit(1);
});
