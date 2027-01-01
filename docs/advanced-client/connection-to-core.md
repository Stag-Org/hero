# ConnectionToHeroCore

> ConnectionToHeroCore is a built-in mechanism to stream commands to local and remote instances of Hero using the same simple interface.

Use `@stag-org/hero-playground` to start Core in the same process, or connect the default `Hero` export from `@stag-org/hero` to an existing Core.

Connections take "transports" that allow it to run over different types of connections and protocols. Hero uses WebSockets as the default transport (`WsTransportToCore`). Find more details [here](../advanced-concepts/client-vs-core.md).

### Configuration {#configuration}

Pass a host string, connection options or an existing `ConnectionToHeroCore` instance in the `connectionToCore` field of [Hero](../basic-client/hero.md).

```js
import Hero from '@stag-org/hero';

const hero = new Hero({
  connectionToCore: { host: 'localhost:1818', maxConcurrency: 4 },
});
```

### Core storage

Set `dataDir` in the process that starts Core. For example, with the default `HeroCore` export from `@stag-org/hero-core`:

```js
import HeroCore from '@stag-org/hero-core';

const core = new HeroCore({ dataDir: './hero-data' });
```

Core resolves relative paths from its working directory. You can also set `ULX_DATA_DIR` before starting Core. All clients connecting to that instance share its storage configuration. Although the client options type accepts `dataDir`, the connection does not send it to Core.

### Options {#options}

The following settings configure the client connection.

- options `IConnectionToCoreOptions`. A set of settings that controls the creation of a "connection" to a `Hero Core`.
  - host `string`. An optional `hostname:port` url that will be used to establish a WebSocket Transport to a Hero Core running on another machine. If no host is provided, a connection to a "locally" running `Core` will be attempted.
  - maxConcurrency `number`. The max number of Heroes to allow to be created at the same time on this connection. Heroes are "active" until the created Hero is closed. If not provided, this number will match the max allowed by a `Core`. It does not change the `Core`'s own limit, which applies to all its connections.
  - instanceTimeoutMillis `number`. The number of milliseconds to give each Hero in this connection to complete a session. A TimeoutError will be thrown if this time is exceeded. NOTE: the timer begins the moment a Hero instance is created, not when the session is actually instantiated. The backlog of local Heroes, along with the backlog on the Hero Core can impact when a session is actually created.
- connection `ConnectionToHeroCore`. A pre-initialized connection to a `Hero Core`. You can use this option to pre-check your connection to a remote connection, or to provide customization to the connection.

## Methods

### connection.connect _()_ {#connect}

Initializes the connection to the specified core. You can use this function if you would like to pre-connect to your remote host and ensure connections are properly established before continuing.

NOTE: this will be automatically called when you pass in a connection to Hero.

#### **Returns**: `Promise`

### connection.disconnect _()_ {#disconnect}

Closes the connection and stops all pending requests.

#### **Returns**: `Promise`
