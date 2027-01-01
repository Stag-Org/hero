# DetachedResources

> DetachedResources is a class to retrieve Hero Resources saved for extraction. They include all network assets loaded to render a page, including CSS, Javascript, Fonts, Web Sockets, XHR/Fetch Requests, and more.

Hero [Resources](../advanced-client/resource.md) represent resources used to render a Page, including the HTTP Requests to retrieve them.

Examples of this include JSON files, HTML Documents, PDFs, etc.

Saving them for extraction can be desirable because you can reload them into a [HeroReplay](../basic-client/hero-replay.md) instance repeatedly without having to restart a Headless browser (which can be significantly slower). Once they're saved, you can rapidly iterate on your extraction logic (eg, to transform a JSON payload) until it produces the desired output.

```js
import Hero, { HeroReplay } from '@stag-org/hero-playground';

// Use a page that loads JSON through XMLHttpRequest.
async function capture(url) {
  const hero = new Hero();
  try {
    await hero.goto(url);
    const xhr = await hero.waitForResource({ type: 'XHR' });
    await hero.addToDetached('xhr', xhr);
    return {
      replaySessionId: await hero.sessionId,
      replaySessionToken: await hero.sessionToken,
    };
  } finally {
    await hero.close();
  }
}

async function replay(options) {
  const saved = new HeroReplay(options);
  try {
    const xhrs = await saved.detachedResources.getAll('xhr');
    return xhrs.map(xhr => xhr.json);
  } finally {
    await saved.close();
  }
}

// const data = await replay(await capture(url));
```

## Properties

### names

Retrieves all names that DetachedResources have been stored with.

#### **Returns** `Promise<string[]>`

## Methods

### detachedResources.get _(name)_ {#get}

Get a single [Resource](../advanced-client/resource.md) extracted with the given name. All [Response](../advanced-client/resource-response.md) data is pre-fetched and decompressed (if necessary).

#### **Arguments**:

- name `string`. The name of the [Resource](../advanced-client/resource.md) to retrieve (assigned during extraction).

#### **Returns**: [`Promise<Resource>`](../advanced-client/resource.md) The [Resource](../advanced-client/resource.md).

### detachedResources.getAll _(name)_ {#get-all}

Get a list of [Resources](../advanced-client/resource.md) extracted with the given name. All [Response](../advanced-client/resource-response.md) data is pre-fetched and decompressed (if necessary).

#### **Arguments**:

- name `string`. The name of the [Resources](../advanced-client/resource.md) to retrieve (assigned during extraction).

#### **Returns**: [`Promise<Resource[]>`](../advanced-client/resource.md) The [Resources](../advanced-client/resource.md).
