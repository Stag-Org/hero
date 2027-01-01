# ResourceResponse

> Resource requests are the raw underlying http request details made to access a resource.

Instances of this class are associated with a resource returned from [`tab.waitForResource`](../advanced-client/tab.md##wait-for-resource), listening for resources [`tab.on('resource')`](../advanced-client/tab.md#resource-event) or from the initial window document load.

## Properties

### browserServedFromCache

Will have a value if http response was served from a browser cache.

#### **Returns** `null | 'service-worker' | 'disk' | 'prefetch' | 'memory'`

### browserLoadFailure

Will have a value if an http error occurred loading this request.

#### **Returns** `string | null`

### headers

Retrieve the actual headers returned to the client (order and casing is preserved)

#### **Returns** `{ [name: string]: string }`

### url

The response url (if redirected).

#### **Returns** `string`

### timestamp

Time the response arrived.

#### **Returns** `Date | null | undefined`

### remoteAddress

IPv4/6 and port of remote socket. `192.168.172.2:5001`

#### **Returns** `string`

### statusCode

Http response status code.

NOTE: this value might be null if no HTTP response occurred, or an error occurred.

#### **Returns** `number`

### statusMessage

Http response status message.

#### **Returns** `string`

### bodyBytes

A `number` indicating bytes returned in the response body.

#### **Type**: `number | undefined`

### bodyTooLargeToRecord

True when the body was larger than the most Core records for a body (32 MiB unless changed, see [Recorded Body Size](../overview/configuration.md#recorded-body-size)). The browser received the whole body, but Core kept none of it: `buffer` resolves to `null`, and `bodyBytes` still has the body's size.

#### **Returns** `boolean`

### buffer

Load the underlying buffer returned by this network response. Resolves to `null` when Core has no body for it, for example when [bodyTooLargeToRecord](#bodytoolargetorecord) is true.

#### **Returns** `Promise<Buffer | null>`

### text

Convert the returned resource body to a string.

#### **Returns** `Promise<string>`

### json

Convert the returned resource body into json.

#### **Returns** `Promise<json>`
