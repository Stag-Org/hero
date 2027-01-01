"use strict";
/** biome-ignore-all lint/correctness/noUndeclaredDependencies: runs in the Docker image, which installs the Hero packages it loads */
// Docker HEALTHCHECK for server.js: opens a WebSocket to the local CoreServer with the token and closes
// it. Exits 0 if the connection opens within 5 seconds.
const WebSocket = require('ws');
const port = process.env.HERO_CORE_PORT ?? 1818;
const socket = new WebSocket(`ws://127.0.0.1:${port}`, {
    headers: { authorization: `Bearer ${process.env.HERO_CORE_AUTH_TOKEN ?? ''}` },
    handshakeTimeout: 5e3,
});
socket.once('open', () => {
    socket.close();
    process.exit(0);
});
socket.once('error', error => {
    console.error(`Hero Core isn't answering on port ${port}: ${error.message}`);
    process.exit(1);
});
//# sourceMappingURL=healthcheck.js.map