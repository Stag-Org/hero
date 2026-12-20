"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const hero_core_1 = require("@stag-org/hero-core");
const hero_testing_1 = require("@stag-org/hero-testing");
const internal_1 = require("@stag-org/hero/lib/internal");
let koaServer;
beforeAll(async () => {
    koaServer = await hero_testing_1.Helpers.runKoaServer();
    koaServer.get('/resources-test', ctx => {
        ctx.body = `<html>
<body>
<a onclick="clicker()" href="#nothing">Click me</a>
</body>
<script>
  let counter = 0;
  function clicker() {
    fetch('/ajax?counter=' + (counter++) );
    return false;
  }
</script>
</html>`;
    });
    koaServer.get('/ajax', ctx => {
        ctx.body = {
            hi: 'there',
        };
    });
});
afterAll(hero_testing_1.Helpers.afterAll);
afterEach(hero_testing_1.Helpers.afterEach);
describe('basic resource tests', () => {
    it('waits for a resource', async () => {
        const exampleUrl = `${koaServer.baseUrl}/resources-test`;
        const hero = new hero_testing_1.Hero();
        hero_testing_1.Helpers.needsClosing.push(hero);
        await hero.goto(exampleUrl);
        await hero.waitForPaintingStable();
        const elem = hero.document.querySelector('a');
        await hero.click(elem);
        const resources = await hero.waitForResources({ type: 'Fetch' });
        expect(resources).toHaveLength(1);
        const findResource = await hero.findResource({ type: 'Fetch' });
        expect(findResource).toBeTruthy();
    });
    it('gets the resource back from a goto', async () => {
        const exampleUrl = `${koaServer.baseUrl}/`;
        const hero = new hero_testing_1.Hero({
            locale: 'en-US,en',
        });
        hero_testing_1.Helpers.needsClosing.push(hero);
        const resource = await hero.goto(exampleUrl);
        const { request, response } = resource;
        expect(await request.headers).toMatchObject({
            Host: koaServer.baseHost,
            Connection: 'keep-alive',
            'Upgrade-Insecure-Requests': '1',
            'User-Agent': expect.any(String),
            Accept: expect.any(String),
            'Accept-Encoding': 'gzip, deflate, br, zstd', // Chrome advertises br and zstd to localhost too
            'Accept-Language': 'en-US,en;q=0.9',
        });
        expect(await request.url).toBe(exampleUrl);
        expect(await request.timestamp).toBeTruthy();
        expect(await request.method).toBe('GET');
        expect(await request.postData).toBeNull();
        expect(await response.headers).toMatchObject({
            'Content-Type': 'text/html; charset=utf-8',
            'Content-Length': expect.any(String),
            Date: expect.any(String),
            Connection: 'keep-alive',
        });
        expect(await response.url).toBe(exampleUrl);
        expect(await response.timestamp).toBeTruthy();
        expect(await response.remoteAddress).toBeTruthy();
        expect(await response.statusCode).toBe(200);
        expect(await response.statusMessage).toBe('OK');
        expect(await response.text).toMatch('<h1>Example Domain</h1>');
    });
    it('waits for resources by default since the previous command', async () => {
        const exampleUrl = `${koaServer.baseUrl}/resources-test`;
        const hero = new hero_testing_1.Hero();
        hero_testing_1.Helpers.needsClosing.push(hero);
        await hero.goto(exampleUrl);
        await hero.waitForPaintingStable();
        const elem = await hero.document.querySelector('a');
        const startCommandId = await hero.lastCommandId;
        await hero.click(elem);
        let sinceCommandId = await hero.lastCommandId;
        const resources = await hero.waitForResources({ type: 'Fetch' });
        expect(resources).toHaveLength(1);
        await expect(hero.waitForResource({ type: 'Fetch' }, { sinceCommandId })).resolves.toStrictEqual(resources[0]);
        await hero.interact({ move: elem });
        await hero.click(elem);
        sinceCommandId = await hero.lastCommandId;
        const resources2 = await hero.waitForResources({ type: 'Fetch' });
        expect(resources2).toHaveLength(1);
        await expect(hero.waitForResource({ type: 'Fetch' }, { sinceCommandId })).resolves.toStrictEqual(resources2[0]);
        let counter = 0;
        const allResources = await hero.waitForResources({
            filterFn: (resource, done) => {
                if (resource.type === 'Fetch') {
                    counter += 1;
                    if (counter === 2)
                        done();
                    return true;
                }
                return false;
            },
        }, { sinceCommandId: startCommandId });
        expect(allResources).toHaveLength(2);
        await hero.close();
    });
    it('waits for a resource loaded since a previous command id', async () => {
        const exampleUrl = `${koaServer.baseUrl}/resources-test`;
        const hero = new hero_testing_1.Hero();
        hero_testing_1.Helpers.needsClosing.push(hero);
        await hero.goto(exampleUrl);
        await hero.waitForPaintingStable();
        let lastCommandId;
        for (let i = 0; i <= 4; i += 1) {
            const elem = hero.document.querySelector('a');
            await hero.click(elem);
            const resources = await hero.waitForResources({ type: 'Fetch' }, { sinceCommandId: lastCommandId });
            lastCommandId = await hero.lastCommandId;
            expect(resources).toHaveLength(1);
            expect(resources[0].url).toContain(`counter=${i}`);
        }
        await expect(hero.findResources({ type: 'Fetch' })).resolves.toHaveLength(5);
    });
    it('can find resources', async () => {
        const exampleUrl = `${koaServer.baseUrl}/resources-test`;
        const hero = new hero_testing_1.Hero();
        hero_testing_1.Helpers.needsClosing.push(hero);
        await hero.goto(exampleUrl);
        await hero.waitForPaintingStable();
        const elem = hero.document.querySelector('a');
        await hero.click(elem);
        await hero.waitForResource({ url: '/ajax?counter' });
        await expect(hero.findResource({ url: '/ajax?counter=0' })).resolves.toBeTruthy();
    });
    it('cancels a pending resource on hero close', async () => {
        const exampleUrl = `${koaServer.baseUrl}/resources-test`;
        const hero = new hero_testing_1.Hero();
        hero_testing_1.Helpers.needsClosing.push(hero);
        await hero.goto(exampleUrl);
        const waitForResource = hero.waitForResource({ type: 'Fetch' });
        // eslint-disable-next-line jest/valid-expect
        const waitError = expect(waitForResource).rejects.toThrow('disconnected');
        await hero.close();
        await waitError;
    });
    it('collects resources for extraction', async () => {
        const hero1 = new hero_testing_1.Hero();
        hero_testing_1.Helpers.needsClosing.push(hero1);
        {
            await hero1.goto(`${koaServer.baseUrl}/resources-test`);
            await hero1.waitForPaintingStable();
            const elem = hero1.document.querySelector('a');
            await hero1.click(elem);
            const resource = await hero1.waitForResource({ type: 'Fetch' });
            expect(resource).toBeTruthy();
            const coreSession1 = await hero1[internal_1.InternalPropertiesSymbol].coreSessionPromise;
            const { resourceMeta, coreTabPromise } = resource[internal_1.InternalPropertiesSymbol];
            const coreTab = await coreTabPromise;
            await coreTab.detachResource('xhr', resourceMeta.id);
            const collected = await coreSession1.getDetachedResources(await hero1.sessionId, 'xhr');
            expect(collected).toHaveLength(1);
            expect(JSON.parse(collected[0].resource.response.buffer.toString())).toEqual({
                hi: 'there',
            });
            await hero1.close();
        }
        // Test that we can load a previous session too
        {
            // another connection needs the session token to read the previous session
            const hero2 = new hero_testing_1.Hero({
                replaySessionId: await hero1.sessionId,
                replaySessionToken: await hero1.sessionToken,
            });
            hero_testing_1.Helpers.needsClosing.push(hero2);
            await hero2.goto(`${koaServer.baseUrl}`);
            await hero2.waitForPaintingStable();
            const coreSession2 = await hero2[internal_1.InternalPropertiesSymbol].coreSessionPromise;
            const collected2 = await coreSession2.getDetachedResources(await hero1.sessionId, 'xhr');
            expect(collected2).toHaveLength(1);
            expect(collected2[0].resource.url).toBe(`${koaServer.baseUrl}/ajax?counter=0`);
            // should prefetch the body
            expect(collected2[0].resource.response.buffer).toBeTruthy();
        }
    });
    it('marks a request or response body that was too large to record', async () => {
        const page = `<html><body>${'x'.repeat(2000)}</body></html>`;
        koaServer.get('/too-large-to-record', ctx => {
            ctx.body = page;
        });
        let posted = '';
        koaServer.post('/too-large-to-record', async (ctx) => {
            for await (const chunk of ctx.req)
                posted += chunk.toString();
            ctx.body = 'ok';
        });
        const hero = new hero_testing_1.Hero();
        hero_testing_1.Helpers.needsClosing.push(hero);
        hero_core_1.Session.get(await hero.sessionId).agent.mitmRequestSession.maxRecordedBodyBytes = 1000;
        const resource = await hero.goto(`${koaServer.baseUrl}/too-large-to-record`);
        // the page still gets all of it
        expect(await hero.document.body.textContent).toBe('x'.repeat(2000));
        expect(resource.response.bodyTooLargeToRecord).toBe(true);
        expect(resource.response.bodyBytes).toBe(Buffer.byteLength(page));
        expect(await resource.response.buffer).toBeNull();
        expect(resource.request.postDataTooLargeToRecord).toBe(false);
        const response = await hero.fetch(`${koaServer.baseUrl}/too-large-to-record`, {
            method: 'post',
            body: 'y'.repeat(2000),
        });
        expect(await response.text()).toBe('ok');
        expect(posted).toBe('y'.repeat(2000));
        const post = await hero.waitForResource({ url: '/too-large-to-record', type: 'Fetch' });
        expect(post.request.postDataTooLargeToRecord).toBe(true);
        expect(await post.request.postData).toBeNull();
        expect(post.response.bodyTooLargeToRecord).toBe(false);
        expect(await post.response.text).toBe('ok');
        // collected resources keep the marks
        const coreSession = await hero[internal_1.InternalPropertiesSymbol].coreSessionPromise;
        const coreTab = await resource[internal_1.InternalPropertiesSymbol].coreTabPromise;
        await coreTab.detachResource('page', resource[internal_1.InternalPropertiesSymbol].resourceMeta.id);
        await coreTab.detachResource('post', post[internal_1.InternalPropertiesSymbol].resourceMeta.id);
        const [collectedPage] = await coreSession.getDetachedResources(await hero.sessionId, 'page');
        expect(collectedPage.resource.response.bodyTooLargeToRecord).toBe(true);
        expect(collectedPage.resource.response.buffer).toBeNull();
        const [collectedPost] = await coreSession.getDetachedResources(await hero.sessionId, 'post');
        expect(collectedPost.resource.request.postDataTooLargeToRecord).toBe(true);
        expect(collectedPost.resource.response.bodyTooLargeToRecord).toBeFalsy();
    });
    it('allows you to block resources', async () => {
        koaServer.get('/block', ctx => {
            ctx.body = `<html>
<head>
  <link rel="stylesheet" href="/test.css" />
</head>
<body>
  <img src="/img.png" alt="Image"/>
</body>
</html>`;
        });
        koaServer.get('/img.png', ctx => {
            ctx.statusCode = 500;
        });
        koaServer.get('/test.css', ctx => {
            ctx.statusCode = 500;
        });
        const hero = new hero_testing_1.Hero({
            blockedResourceTypes: ['BlockAssets'],
        });
        hero_testing_1.Helpers.needsClosing.push(hero);
        const resources = [];
        await hero.activeTab.on('resource', event => resources.push(event));
        await hero.goto(`${koaServer.baseUrl}/block`);
        await hero.waitForPaintingStable();
        await new Promise(setImmediate);
        expect(resources).toHaveLength(1);
        expect(await resources[0].response.statusCode).toBe(200);
        expect(resources[0].type).toBe('Document');
    });
    it('allows you to block urls: strings', async () => {
        koaServer.get('/block-strings', ctx => {
            ctx.body = `<html>
<head>
  <link rel="stylesheet" href="/foo/bar/42.css?x=foo&y=%20baz" />
</head>
<body>
  <img src="/baz/bar.png" alt="Image"/>
</body>
</html>`;
        });
        koaServer.get('/foo/bar/42.css', ctx => {
            ctx.statusCode = 500;
        });
        koaServer.get('/baz/bar.png', ctx => {
            ctx.statusCode = 500;
        });
        const hero = new hero_testing_1.Hero({
            blockedResourceUrls: ['42.css?x=foo', '/baz/'],
        });
        hero_testing_1.Helpers.needsClosing.push(hero);
        const resources = [];
        await hero.activeTab.on('resource', event => resources.push(event));
        await hero.goto(`${koaServer.baseUrl}/block-strings`);
        await hero.waitForPaintingStable();
        await new Promise(setImmediate);
        expect(resources).toHaveLength(1);
        expect(await resources[0].response.statusCode).toBe(200);
        expect(resources[0].type).toBe('Document');
    });
    it('allows you to block urls: RegExp', async () => {
        koaServer.get('/block-regexes', ctx => {
            ctx.body = `<html>
<head>
  <link rel="stylesheet" href="/foo/bar/42.css?x=foo&y= baz" />
</head>
<body>
  <img src="/baz/bar.png" alt="Image"/>
</body>
</html>`;
        });
        koaServer.get('/foo/bar/42.css', ctx => {
            ctx.statusCode = 500;
        });
        koaServer.get('/baz/bar.png', ctx => {
            ctx.statusCode = 500;
        });
        const hero = new hero_testing_1.Hero({
            blockedResourceUrls: [/.*\?x=foo/, /\/baz\//],
        });
        hero_testing_1.Helpers.needsClosing.push(hero);
        const resources = [];
        await hero.activeTab.on('resource', event => resources.push(event));
        await hero.goto(`${koaServer.baseUrl}/block-regexes`);
        await hero.waitForPaintingStable();
        await new Promise(setImmediate);
        expect(resources).toHaveLength(1);
        expect(await resources[0].response.statusCode).toBe(200);
        expect(resources[0].type).toBe('Document');
    });
    it('allows you to intercept requests: strings', async () => {
        koaServer.get('/intercept-strings', ctx => {
            ctx.body = `<html>
        <head>
          <title>hero</title>
        </head>
        <body>
          Hero is a browser automation library.
        </body>
      </html>`;
        });
        const newBody = `
    <html>
      <head>
        <title>hero</title>
      </head>
      <body>
        Hero is a browser automation tool.
      </body>
    </html>`;
        const hero = new hero_testing_1.Hero({
            interceptedResources: [
                {
                    url: 'intercept-strings',
                    body: newBody,
                },
            ],
        });
        hero_testing_1.Helpers.needsClosing.push(hero);
        await hero.goto(`${koaServer.baseUrl}/intercept-strings`);
        await hero.waitForPaintingStable();
        const outerHtml = await hero.document.documentElement.outerHTML;
        await new Promise(setImmediate);
        expect(outerHtml).toContain('Hero is a browser automation tool.');
    });
    it('allows you to intercept requests: RegExp', async () => {
        koaServer.get('/intercept-regexes', ctx => {
            ctx.body = `<html>
        <head>
          <title>hero</title>
        </head>
        <body>
          Hero is a browser automation library.
        </body>
      </html>`;
        });
        const newBody = `
    <html>
      <head>
        <title>hero</title>
      </head>
      <body>
        Hero is a browser automation tool.
      </body>
    </html>`;
        const hero = new hero_testing_1.Hero({
            interceptedResources: [
                {
                    url: /intercept-regexes/,
                    body: newBody,
                },
            ],
        });
        hero_testing_1.Helpers.needsClosing.push(hero);
        await hero.goto(`${koaServer.baseUrl}/intercept-regexes`);
        await hero.waitForPaintingStable();
        const outerHtml = await hero.document.documentElement.outerHTML;
        await new Promise(setImmediate);
        expect(outerHtml).toContain('Hero is a browser automation tool.');
    });
});
//# sourceMappingURL=resources.test.js.map