import '@stag-org/commons/lib/SourceMapSupport';
import ShutdownHandler from '@stag-org/commons/lib/ShutdownHandler';
import Core, { CoreServer } from '@stag-org/hero-core';
import { randomBytes } from 'crypto';

/**
 * A simple Hero Core server. Clients connect with:
 *
 *   new Hero({ connectionToCore: { host: '<address>', authToken: '<token>' } })
 *
 * Set HERO_CORE_AUTH_TOKEN to choose the token; otherwise one is generated and printed.
 * The server listens on 127.0.0.1 unless HERO_CORE_HOST is set.
 */
(async () => {
  const port = parseInt(process.argv[2] ?? '1337', 10);
  const authToken = process.env.HERO_CORE_AUTH_TOKEN ?? randomBytes(24).toString('base64url');

  const core = await Core.start();
  const server = new CoreServer(core, {
    authToken,
    port,
    host: process.env.HERO_CORE_HOST ?? '127.0.0.1',
  });
  const address = await server.listen();
  ShutdownHandler.register(async () => {
    await server.close();
    await Core.shutdown();
  });

  console.log('Started Hero Core at %s', address);
  if (!process.env.HERO_CORE_AUTH_TOKEN)
    console.log('Clients connect with authToken %s', authToken);
})().catch(console.error);
