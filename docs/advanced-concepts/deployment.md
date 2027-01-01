# Deployment

Hero's architecture is split into two processes: a Client and a Core. It's recommended that you read [client vs core](./client-vs-core.md) to understand the difference.

When you start to think about deploying Hero onto a server, you have a few options:

## Run the Hero Core service image

`ghcr.io/stag-org/hero-core-service` runs Hero Core behind a `CoreServer`, with headed Chrome on a virtual display. Stag-Org members can run it on any machine with Docker, and point clients at it. With the [`hero-service`](./docker-service.md#install-the-command) command:

```bash
hero-service start
hero-service run node my-script.js
```

[Docker Service](./docker-service.md) covers where its parts are, its commands and variables, running it without the command, and updating it.

> The hosted Cloud service from before the fork (`@ulixee/cloud`) isn't supported: it runs an older Hero Core that a `@stag-org/hero` client doesn't accept, and it is no longer maintained. [Cloud](../futures/cloud.md) discusses what may replace it.

### Setting Up the Client

Your [Hero](../basic-client/hero.md) instance must be configured to point at this Remote Core. Set `HERO_CORE_HOST` and `HERO_CORE_AUTH_TOKEN` and create `new Hero()` with no options, or pass them yourself:

NOTE: you can use the `@stag-org/hero` npm package if you don't want to install a full browser engine on the machine coordinating all your scrapes. That example is shown below.

```javascript
const Hero = require('@stag-org/hero');

(async () => {
  const hero = new Hero({
    connectionToCore: {
      host: 'localhost:1818',
      authToken: process.env.HERO_CORE_AUTH_TOKEN,
    },
  });

  await hero.goto('https://example.org');
})().catch(console.log);
```

The server speaks plain `ws://`. Keep it on a private network or behind TLS (see [Secure deployment](#secure-deployment-via-nginx-and-tls) below) before clients reach it over the internet.

## Fullstack

If you want to run Hero all in one process, you'll want to run a fullstack deployment. Make sure you add both client and core to your project.

```bash
pnpm add @stag-org/hero @stag-org/hero-core @stag-org/net
```

If pnpm blocks dependency scripts, run `pnpm approve-builds`. Review the list and approve only the trusted packages this installation needs for Chrome, the SQLite binding (`better-sqlite3`), and the Hero socket worker (`@stag-org/unblocked-agent-mitm-socket`). Then run `pnpm install` again.

To connect your client and core, you'll create a transport bridge that will pipe commands back and forth.

```javascript
import HeroCore from '@stag-org/hero-core';
import { TransportBridge } from '@stag-org/net';
import Hero, { ConnectionToHeroCore } from '@stag-org/hero';

const bridge = new TransportBridge();
const connectionToCore = new ConnectionToHeroCore(bridge.transportToCore);

const heroCore = new HeroCore();
// this script and Core are one program (see Running Core for More Than One Client)
heroCore.addConnection(bridge.transportToClient, { trusted: true });

async function main() {
  // hero will connect directly
  const hero = new Hero({ connectionToCore });
  try {
    await hero.goto('https://example.org');
    console.log(await hero.document.title);
  } finally {
    await hero.close();
  }
}

await main().finally(() => connectionToCore.disconnect()).finally(() => heroCore.close());
```

## Serve Core with CoreServer

`@stag-org/hero-core` includes `CoreServer`, a WebSocket server for Core that requires a shared secret from every client, refuses connections from web pages and limits message size. See [Running Core for More Than One Client](./multiple-clients.md).

```js
import HeroCore, { CoreServer } from '@stag-org/hero-core';

const server = new CoreServer(new HeroCore(), {
  authToken: process.env.HERO_CORE_AUTH_TOKEN,
  host: '127.0.0.1',
  port: 1818,
});
await server.listen();
```

## Integrate with a node Http(s) Server

Core does not authenticate connections itself. If you attach it to your own server, authenticate each connection before calling `heroCore.addConnection()` (see [Running Core for More Than One Client](./multiple-clients.md)).

If you have an existing HTTP server and you want to run your client code separately, you can integrate with an Http/Https server (eg, you might do this to load balance a large volume of scrapes).

Add `@stag-org/hero-core` and `@stag-org/net` to your server project:

```bash
pnpm add @stag-org/hero-core @stag-org/net ws
```

```js
import HeroCore from '@stag-org/hero-core';
import { WsTransportToClient } from '@stag-org/net';
import * as WebSocket from 'ws';
import * as http from 'http';
import * as https from 'https';

const heroCore = new HeroCore();

// Attach Hero to your Http or Https Server
async function bindHeroCore(yourHttpServer: http.Server | https.Server) {

  const wsServer = new WebSocket.Server({
    server: yourHttpServer,
  });
  wsServer.on('connection', (ws, req) => {
    // OPTIONAl: it's configured to listen on a path
    if (req.url.startsWith('/hero')) {
      const transport = new WsTransportToClient(ws, req);
      heroCore.addConnection(transport);
    }
  });
}
```

Add `@stag-org/hero` to your client project:

```bash
pnpm add @stag-org/hero
```

```js
// Connect to your server IP and port as configured above
async function runHero(serverIpAndPort: string) {
  // hero will dial your IP:PORT/<OPTIONAL PATH>
  const hero = new Hero({ connectionToCore: { host: `${serverIpAndPort}/hero` } });
  await hero.goto('https://example.org');
}
```

NOTE: If you don't have an existing Http server, a normal NodeJs server will suffice.

```js
import * as http from 'http';

const server = new http.Server();
await new Promise(resolve => server.listen(8080, resolve));
```

## Secure deployment via Nginx and TLS

Use Nginx for TLS and an IP allowlist. Let CoreServer authenticate the client with its bearer token.
Basic Auth also uses the `Authorization` header and would conflict with that token.

Point your domain at the proxy and supply the same secret to the server and client.
Use a randomly generated token of at least 16 characters without whitespace.
Keep the backend on loopback so clients must go through the proxy.

1. Install nginx for our proxy solution: `sudo apt-get  install nginx`
2. Install certbot for generating SSL certificates: `sudo apt install certbot python3-certbot-nginx`
3. Obtain SSL certificate: `sudo certbot certonly --nginx`
4. Create an Nginx configuration - make sure to replace `your_domain.com` with your domain (previously chosen for the SSL certificate) and `xx.xx.xxx.xxx` with the IP addresses you intend to use: `sudo nano /etc/nginx/sites-available/websocket` and add the following:

```console
server {
    listen 443 ssl;
    server_name your_domain.com;

    ssl_certificate /etc/letsencrypt/live/your_domain.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/your_domain.com/privkey.pem;

    # add IP addresses to allow
    allow xx.xx.xxx.xxx;
    allow xx.xx.xxx.xxx;
    deny all;

    location / {
        proxy_pass http://127.0.0.1:1818;
        proxy_set_header Authorization $http_authorization;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
    }
}
```

5. Activate the configuration via a symlink, test it and on success, restart the Nginx service:

```console
sudo ln -s /etc/nginx/sites-available/websocket /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl restart nginx
```

6. Start CoreServer on `127.0.0.1:1818` as above. For the [Docker service](./docker-service.md), publish the port with `-p 127.0.0.1:1818:1818`.
7. Connect from an allowed address. The Hero client sends the token in the WebSocket upgrade request.

```js
import Hero from '@stag-org/hero';

const hero = new Hero({
  connectionToCore: {
    host: 'wss://your_domain.com',
    authToken: process.env.HERO_CORE_AUTH_TOKEN,
  },
});
```
