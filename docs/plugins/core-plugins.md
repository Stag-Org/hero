# Core Plugins

> Core plugins extend Hero's backend functionality at the Core level. These plugins have full control over TCP fingerprinting, header order, HTML rendering, audio codecs and thousands of other variables that allow undetectable emulation of any browser you desire.

## Creating Your Own Core Plugin

Adding a new plugin is as simple as creating a javascript class with the correct properties and methods, then registering it with `hero.use()`.

We recommend using the CorePlugin base class provided by `@stag-org/hero-plugin-utils`, which handles setting most of the required properties and methods, everything except the static `id` property. Here's a simple plugin that adds a single hello() method to hero, which returns a greeting from Core.

```javascript
import { ClientPlugin, CorePlugin } from '@stag-org/hero-plugin-utils';

export class ClientHelloPlugin extends ClientPlugin {
  static id = 'hello-plugin';
  static coreDependencyIds = ['hello-plugin'];

  onHero(hero, sendToCore) {
    hero.hello = name => sendToCore('hello-plugin', name);
  }
}

export class CoreHelloPlugin extends CorePlugin {
  static id = 'hello-plugin';

  onClientCommand(_context, name) {
    return `Hello ${name}`;
  }
}
```

As shown above, you can export multiple plugins from the same file. Also a client/core plugin combination can share the same `id` (unlike two core plugins, which must each have unique ids).

A Core plugin runs inside Core, so it must be registered where Core runs. You do need to understand the [Client vs Core](../advanced-concepts/client-vs-core.md) separation. Wherever your `Core` process is going to be initialized, register the plugin with `@stag-org/hero-core`:

```javascript
import Hero, { Core } from '@stag-org/hero-playground';
import { ClientHelloPlugin, CoreHelloPlugin } from './HelloPlugin.js';

Core.use(CoreHelloPlugin);
const hero = new Hero();
try {
  hero.use(ClientHelloPlugin);
  console.log(await hero.hello('World'));
} finally {
  await hero.close();
}
```

A registered Core plugin is available to every session. A client plugin that depends on it (through `coreDependencyIds`) works once the Core plugin is registered. If a client asks for a Core plugin that is not registered, creating the session fails with an error that names the plugin.

### Loading plugins requested by a client {#dynamic-plugin-loading}

Core can also load a plugin that a client names, by module name or file path:

```javascript
import { createRequire } from 'node:module';
import Hero from '@stag-org/hero-playground';

const hero = new Hero();
try {
  hero.use(createRequire(import.meta.url).resolve('./HelloPlugin.js'));
  console.log(await hero.hello('World'));
} finally {
  await hero.close();
}
```

Loading a module runs its code on the machine running Core, so this is off by default. Turn it on only when every client that connects to Core is trusted to run code there, for example a script and Core in the same process or on your own machine:

```javascript
import HeroCore from '@stag-org/hero-core';

HeroCore.allowDynamicPluginLoading = true;
```

Up to version 2.0.0-alpha.35, `allowDynamicPluginLoading` defaulted to `true`.

The rest of this page documents the various functionalities you can add to your class.

## Constructor

### new CorePlugin<em>(createOptions)</em>

Core creates each active plugin with one `ICorePluginCreateOptions` object. For example, inside a subclass constructor, pass the options to the base class before using the instance.

```js
// Inside constructor(options), after super(options)
const { emulationProfile, corePlugins, sessionSummary, logger } = options;
const sessionId = sessionSummary.id;
```

#### **Arguments**:

- createOptions `ICorePluginCreateOptions`
  - emulationProfile `IEmulationProfile`. The session profile. Its `userAgentOption` and `browserEngine` fields are optional.
  - corePlugins `ICorePlugins`. The plugin manager. The base class exposes it as `this.plugins`.
  - sessionSummary `ISessionSummary`. The session ID can be `null` when the plugin runs outside a session.
  - logger `IBoundLog`. The logger for this instance.
  - customConfig Optional configuration supplied for this plugin.
  - dataDir Optional path to Core's data directory.

## Class Properties

### CorePlugin.id _required_

This should usually be set to the plugin's npm package name.

#### **Type**: `string`

### CorePlugin.type _required_

This tells Hero that the plugin is a CorePlugin. It must always be set.

#### **Type**: `string`. This must always be set to `'CorePlugin'`.

## Instance Method Hooks

The following methods are optional. Add them to your plugin as needed.

NOTE: Many of these API calls allow you to tap into the underlying [Unblocked Plugin](https://github.com/Stag-Org/hero/tree/main/plugins) Specification ([spec](https://github.com/Stag-Org/hero/tree/main/specification)). You can find detailed documentation in the two projects listed above.

### configure<em>(config)</em>

This hook is called during the initialization of a session/browserEmulator.

#### **Arguments**:

- config `object` Receives any (or none) of the following:
  - viewport `Viewport`. This is an object containing browser width and height as well as screenWidth and screenHeight, among other properties.
  - geolocation `Geolocation`. This is an object containing longtitude and latitude, among other properties.
  - timezoneId `string`. The configured unicode TimezoneId or host default (eg, America/New_York).
  - locale `string`. The configured locale in use (eg, en-US).
  - upstreamProxyUrl `string`. A socks5 or http proxy url (and optional auth) to use for all HTTP requests in this session. See Hero constructor for details.
  - upstreamProxyUseSystemDns `boolean`. A variable to indicate DNS should be resolved on the host machine. By default, if a proxy is used, hosts will be resolved by the remote proxy.
  - upstreamProxyIpMask `object`. Optional settings to mask the Public IP Address of a host machine when using a proxy. See Hero constructor for details.
  - dnsOverTlsProvider `object`. Configure the host and port to use for DNS over TLS. See Hero constructor for details.

Modify any value in the object to change it session-wide.

#### **Returns** `void`

### onNewBrowser<em>(browser, userConfig)</em> *optional*

This is called every time a new browser engine is started, which may not be every session. A Core Plugin can add to the launch arguments that will sent to the process creation of the browser:
- For Chrome, a list can be found [here](https://peter.sh/experiments/chromium-command-line-switches/)

Since 2.0.0-alpha.37 the default browser emulator no longer passes flags whose effect a page can measure, such as `--disable-background-timer-throttling`, `--disable-ipc-flooding-protection`, `--allow-running-insecure-content`, `--hide-scrollbars` and `--disable-extensions` (the full list is `removedPageMeasurableFlags` in `@stag-org/default-browser-emulator/lib/helpers/configureBrowserLaunchArgs`). To add one back, push it here:

```js
class KeepTimersRunning extends CorePlugin {
  static id = 'keep-timers-running';
  onNewBrowser(browser) {
    browser.engine.launchArguments.push('--disable-background-timer-throttling');
  }
}
```

#### **Arguments**:

- browser `IBrowser`. The Agent browser. Arguments can be manipulated on the `engine.launchArguments` property.
- userConfig `IBrowserUserConfig`. Additional options provided to launch this instance.
  - showChrome: `boolean` - has the user requested to show the browser
  - disableGpu: `boolean` - has the user requested to disable the gpu
  - showDevtools: `boolean` - has the user requested to automatically show devtools

#### **Returns** `Promise` | `void`

### onClientCommand<em>(meta, ...args)</em> _optional_

This method is called every time a ClientPlugin calls sendToCore to this plugin's ID.

#### **Arguments**:

- meta `OnClientCommandMeta`.
  - page `IPage`. The given Unblocked Agent `Page`.
  - frame `IFrame`. The given Unblocked Agent `Frame` if applicable.
- args: `any[]`. Whatever args the ClientPlugin passed through sendToCore.

#### **Returns** `Promise` | `void`

### onDnsConfiguration<em>(settings: IDnsSettings)</em>

Configures the DNS over TLS connection that Chrome defaults to using if your DNS provider supports it.

#### **Returns** `Promise` | `void`

### onTcpConfiguration<em>(settings: ITcpSettings)</em>

Some Tcp settings vary based on the Operating System making http requests.
Current supports:

- `windowSize`
- `ttl`

Alter the object's values to change session-wide.

#### **Returns** `Promise` | `void`

### onTlsConfiguration<em>(settings: ITlsSettings)</em>

Emulate the ClientHello signature, which can vary between browser versions

#### **Returns** `Promise` | `void`

### onHttp2SessionConnect<em>(request: IHttpResourceLoadDetails, settings: IHttp2ConnectSettings)</em>

A callback is provided for each HTTP2 Session that is created allowing you to customize the initial SETTINGS and WINDOW_UPDATE frames.

Current Supports
- `settings`. Http2RequestSettings using keys from Node.js settings (https://nodejs.org/api/http2.html#http2_settings_object)
- `localWindowSize`. A value to trigger a WINDOW_UPDATE frame with the initial connect.

Alter the object's values per Http2 Session.

#### **Returns** `Promise` | `void`

### beforeHttpRequest<em>(request: IHttpResourceLoadDetails)</em>

A callback is provided for each HTTP request where you are given the opportunity to re-order, re-case, and add or remove headers so that they resemble real browser requests. Headless Chrome is known to provide headers in different order on occasion from headed. See [DoubleAgent](https://github.com/Stag-Org/hero/tree/main/research/double-agent) for details.

#### **Returns** `Promise` | `void`

### beforeHttpResponse<em>(resource: IHttpResourceLoadDetails)</em>

Callbacks on each cookie set, and to return the valid list of cookies. This callback can be used to simulate cookie behavior that varies from the underlying browser - for instance Safari 13.

#### **Returns** `Promise` | `void`

### onNewPage<em>(page: IPage)</em>

This is called every time a new page/iframe is loaded. Use this hook to modify the DOM environment (i.e., to emulate various browser features) before a website loads.

#### **Returns** `Promise`

### onNewWorker<em>(worker: IWorker)</em>

This is called every time a new worker is loaded within a page. Use this hook to modify the DOM environment (i.e., to emulate various browser features) before a website loads.

#### **Returns** `Promise`

### websiteHasFirstPartyInteraction<em>(url: URL)</em>

Callback to indicate a domain has "first-party" interaction. Some browsers, like Safari 13.1, started granting cookie storage to websites only after a user has directly interacted with them.

#### **Returns** `Promise` | `void`

### playInteractions<em>(interactions, runFn, helper)</em>

Use this method if you want to change the speed or randomness of user Interactions (mouse movements, typing, etc).

#### **Returns** `Promise`

### adjustStartingMousePoint<em>(point, helper)</em>

This is used within Core to start the mouse Interactions correctly.

#### **Returns** `Promise`
