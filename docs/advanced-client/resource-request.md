# ResourceRequest

> Resource requests are the raw underlying http request details made to access a resource.

Instances of this class are associated with a resource returned from [`tab.waitForResource`](../advanced-client/tab.md##wait-for-resource), listening for resources [`tab.on('resource')`](../advanced-client/tab.md#resource-event) or from the initial window document load.

## Properties

### headers

Retrieve the actual headers sent to the server (order and casing is preserved)

#### **Returns** `{ [name: string]: string }`

### url

The requested url.

#### **Returns** `string`

### timestamp

ISO formatted date string.

#### **Returns** `string`

### method

Http method. Possible values: `GET, POST, PUT, DELETE`.

#### **Returns** `string`

### postData

Data sent to perform this request (if http post). Resolves to `null` when Core has no body for it, for example when [postDataTooLargeToRecord](#postdatatoolargetorecord) is true.

#### **Returns** `Promise<Buffer | null>`

### postDataTooLargeToRecord

True when the request body was larger than the most Core records for a body (32 MiB unless changed, see [Recorded Body Size](../overview/configuration.md#recorded-body-size)). The website received the whole body, but Core kept none of it, so `postData` resolves to `null`.

#### **Returns** `boolean`
