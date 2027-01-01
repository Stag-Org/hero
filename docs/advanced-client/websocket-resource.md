# WebsocketResource

> Websocket Resources are core websocket connections between a client and server.

Instances of this class are associated with a resource returned from [`tab.waitForResource`](../advanced-client/tab.md##wait-for-resource), listening for resources [`tab.on('resource')`](../advanced-client/tab.md#resource-event) or from the initial window document load. It contains all properties of a `Resource` in addition to an ability to subscribe to messages sent back and forth.

## Properties

### request

The Http Upgrade request used to create this Websocket.

#### **Returns** [`ResourceRequest`](../advanced-client/resource-request.md)

### response

A simulation of an HTTP response pieced together from the socket headers returned during a normal HTTP upgrade.

#### **Returns** [`ResourceResponse`](../advanced-client/resource-response.md)

### url

The Http Upgrade url.

#### **Returns** `string`

### type

The type of resource.

#### **Returns** `'Websocket'`

### isRedirect

Was this request redirected

#### **Returns** `boolean`

### messages

Read the messages collected so far. Use [on](#on) to subscribe to new messages.

#### **Returns** [`Promise<WebsocketMessage[]>`](#websocket-message)

## Methods

### on<em>('message', callback: [`WebsocketMessage`](#websocket-message) => any)</em> {#on}

Called on each websocket message returned.

#### `WebsocketMessage` contain: {#websocket-message}
- message `string | Buffer` - the contents of the message
- source `server | client` - where the message originated

#### **Returns** `Promise<void>`

### off<em>('message', callback: [`WebsocketMessage`](#websocket-message) => any)</em> {#off}

Unsubscribe to messages.

#### **Returns** `Promise<void>`

### once<em>('message', callback: [`WebsocketMessage`](#websocket-message) => any)</em> {#once}

Subscribe to a single websocket message

#### **Returns** `Promise<void>`

### addEventListener<em>('message', callback: [`WebsocketMessage`](#websocket-message) => any)</em> {#add-event-listener}

Alias for `on('message', callback')`

#### **Returns** `Promise<void>`

### removeEventListener<em>('message', callback: [`WebsocketMessage`](#websocket-message) =>  any)</em> {#remove-event-listener}

Alias for `off('message', callback')`

#### **Returns** `Promise<void>`


### text {#text}

Invalid call. Throws an Error. To subscribe to messages, see `on('message', callback)`

#### **Returns** `Promise<string>`

### json {#json}

Invalid call. Throws an Error. To subscribe to messages, see `on('message', callback)`

#### **Returns** `Promise<json>`
