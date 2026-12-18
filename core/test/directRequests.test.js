"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const http = require("http");
const net = require("net");
const zlib = require("zlib");
const proxy_1 = require("proxy");
const hero_testing_1 = require("@stag-org/hero-testing");
const index_1 = require("../index");
const DirectRequests_1 = require("../lib/DirectRequests");
let connection;
beforeAll(() => {
    const core = new index_1.default();
    connection = core.addConnection();
    hero_testing_1.Helpers.onClose(() => connection.disconnect(), true);
});
afterAll(hero_testing_1.Helpers.afterAll);
afterEach(hero_testing_1.Helpers.afterEach);
async function createSession(options = {}) {
    const meta = await connection.createSession({ locale: 'de-DE,fr', ...options });
    const session = index_1.Session.get(meta.sessionId);
    hero_testing_1.Helpers.needsClosing.push(session);
    return { session: session, tab: index_1.Session.getTab(meta) };
}
/** Header names and values in order, without the ones that legitimately differ between two requests. */
function comparable(raw, skip = []) {
    const pairs = [];
    for (let i = 0; i < raw.length; i += 2) {
        if (skip.includes(raw[i].toLowerCase()))
            continue;
        pairs.push([raw[i], raw[i + 1]]);
    }
    return pairs;
}
/** Every cookie sent, from one header or several (HTTP/2 sends each cookie as its own field). */
function cookiesOf(request) {
    if (!request)
        throw new Error('The request was not seen.');
    return comparable(request.rawHeaders)
        .filter(x => x[0].toLowerCase() === 'cookie')
        .flatMap(x => x[1].split('; '))
        .filter(Boolean);
}
function recordingHandler(seen, respond) {
    return (req, res) => {
        const chunks = [];
        req.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
        req.on('end', () => {
            seen.push({
                url: req.url,
                method: req.method,
                rawHeaders: req.rawHeaders,
                body: Buffer.concat(chunks).toString(),
            });
            if (respond)
                return respond(req, res);
            res.setHeader('content-type', 'text/html');
            res.setHeader('access-control-allow-origin', '*');
            res.end('<html><body>ok</body></html>');
        });
    };
}
describe('headers', () => {
    test('a navigation sends the same headers in the same order as the browser (HTTP/2)', async () => {
        const seen = [];
        const server = await hero_testing_1.Helpers.runHttp2Server(recordingHandler(seen));
        const { session, tab } = await createSession();
        await tab.goto(`${server.url}page`);
        await tab.waitForLoad('DomContentLoaded');
        const browser = seen.find(x => x.url === '/page');
        const response = await session.request(`${server.url}page`);
        expect(response.status).toBe(200);
        expect(response.protocol).toBe('h2');
        expect(response.body.toString()).toContain('ok');
        const direct = seen.filter(x => x.url === '/page')[1];
        expect(comparable(direct.rawHeaders)).toEqual(comparable(browser.rawHeaders));
        expect(comparable(direct.rawHeaders).map(x => x[0])).toContain('priority');
    });
    test('a navigation sends the same headers in the same order as the browser (HTTP/1.1)', async () => {
        const seen = [];
        const server = await hero_testing_1.Helpers.runHttpsServer(recordingHandler(seen));
        const { session, tab } = await createSession();
        await tab.goto(`${server.baseUrl}/page`);
        await tab.waitForLoad('DomContentLoaded');
        const browser = seen.find(x => x.url === '/page');
        const response = await session.request(`${server.baseUrl}/page`);
        expect(response.protocol).toBe('http/1.1');
        const direct = seen.filter(x => x.url === '/page')[1];
        expect(comparable(direct.rawHeaders)).toEqual(comparable(browser.rawHeaders));
    });
    test('a fetch sends the same headers as fetch() in the page', async () => {
        const seen = [];
        const server = await hero_testing_1.Helpers.runHttp2Server(recordingHandler(seen));
        const crossSite = await hero_testing_1.Helpers.runHttpsServer(recordingHandler(seen));
        const { session, tab } = await createSession();
        await tab.goto(`${server.url}page`);
        await tab.waitForLoad('DomContentLoaded');
        const frame = tab.mainFrameEnvironment.frame;
        await frame.evaluate(`fetch('${server.url}api?a=1').then(r => r.text())`);
        await frame.evaluate(`fetch('${crossSite.baseUrl}/api?b=1').then(r => r.text())`);
        await frame.evaluate(`fetch('${server.url}post', { method: 'POST', body: JSON.stringify({ x: 1 }), headers: { 'content-type': 'application/json' } }).then(r => r.text())`);
        await session.request(`${server.url}api?a=1`, { mode: 'fetch', referrer: `${server.url}page` });
        await session.request(`${crossSite.baseUrl}/api?b=1`, {
            mode: 'fetch',
            referrer: `${server.url}page`,
        });
        await session.request(`${server.url}post`, {
            mode: 'fetch',
            method: 'POST',
            referrer: `${server.url}page`,
            body: JSON.stringify({ x: 1 }),
            headers: { 'content-type': 'application/json' },
        });
        for (const path of ['/api?a=1', '/api?b=1', '/post']) {
            const [browser, direct] = seen.filter(x => x.url === path);
            expect(direct).toBeTruthy();
            expect(comparable(direct.rawHeaders)).toEqual(comparable(browser.rawHeaders));
            expect(direct.body).toBe(browser.body);
        }
    });
    test('a browserless session sends the same headers as a browser session', async () => {
        const seen = [];
        const server = await hero_testing_1.Helpers.runHttp2Server(recordingHandler(seen));
        const { session, tab } = await createSession();
        await tab.goto(`${server.url}page`);
        await tab.waitForLoad('DomContentLoaded');
        const { session: browserless } = await createSession({
            mode: 'browserless',
            userAgent: session.emulationProfile.userAgentOption.string,
        });
        expect(browserless.browserContext).toBeFalsy();
        await browserless.request(`${server.url}page`);
        const [browser, direct] = seen.filter(x => x.url === '/page');
        expect(comparable(direct.rawHeaders)).toEqual(comparable(browser.rawHeaders));
    });
});
describe('cookies', () => {
    test('flow both ways between the browser and requests', async () => {
        const seen = [];
        const server = await hero_testing_1.Helpers.runHttp2Server(recordingHandler(seen, (req, res) => {
            if (req.url === '/set-by-page') {
                res.setHeader('set-cookie', ['page=1; Path=/', 'lax=2; SameSite=Lax']);
            }
            if (req.url === '/set-by-request') {
                res.setHeader('set-cookie', 'fromRequest=3; Path=/; HttpOnly');
            }
            res.setHeader('content-type', 'text/html');
            res.end('<html><body>ok</body></html>');
        }));
        const { session, tab } = await createSession();
        await tab.goto(`${server.url}set-by-page`);
        await tab.waitForLoad('DomContentLoaded');
        await tab.mainFrameEnvironment.frame.evaluate(`document.cookie = 'script=4'`);
        await session.request(`${server.url}set-by-request`);
        const sent = seen.find(x => x.url === '/set-by-request');
        expect(cookiesOf(sent).sort()).toEqual(['lax=2', 'page=1', 'script=4']);
        await tab.goto(`${server.url}after`);
        await tab.waitForLoad('DomContentLoaded');
        const browser = seen.find(x => x.url === '/after');
        expect(cookiesOf(browser)).toContain('fromRequest=3');
        // and the same cookie fields, in the same order, as the browser
        await session.request(`${server.url}after`);
        const direct = seen.filter(x => x.url === '/after')[1];
        expect(comparable(direct.rawHeaders)).toEqual(comparable(browser.rawHeaders));
    });
    test('a browserless session keeps its own cookies and honours SameSite', async () => {
        const seen = [];
        const server = await hero_testing_1.Helpers.runHttpsServer(recordingHandler(seen, (req, res) => {
            if (req.url === '/login') {
                res.setHeader('set-cookie', [
                    'plain=1; Path=/',
                    'strict=2; SameSite=Strict; Secure',
                    'none=3; SameSite=None; Secure',
                    'gone=4; Max-Age=0',
                ]);
            }
            res.end('ok');
        }));
        const { session } = await createSession({ mode: 'browserless' });
        await session.request(`${server.baseUrl}/login`);
        await session.request(`${server.baseUrl}/same-site`);
        // a cross-site fetch only gets SameSite=None cookies
        await session.request(`${server.baseUrl}/cross-site`, {
            mode: 'fetch',
            referrer: 'https://www.example.org/',
        });
        // a cross-site navigation also gets Lax (and unspecified) cookies
        await session.request(`${server.baseUrl}/cross-site-nav`, {
            referrer: 'https://www.example.org/',
        });
        const cookieFor = (url) => cookiesOf(seen.find(x => x.url === url)).sort();
        expect(cookieFor('/same-site')).toEqual(['none=3', 'plain=1', 'strict=2']);
        expect(cookieFor('/cross-site')).toEqual(['none=3']);
        expect(cookieFor('/cross-site-nav')).toEqual(['none=3', 'plain=1']);
    });
});
test('follows redirects like Chrome and decodes the body', async () => {
    const seen = [];
    const server = await hero_testing_1.Helpers.runHttpsServer(recordingHandler(seen, (req, res) => {
        if (req.url === '/form') {
            res.statusCode = 303;
            res.setHeader('location', '/result');
            return res.end();
        }
        if (req.url === '/moved') {
            res.statusCode = 301;
            res.setHeader('location', '/gzipped');
            return res.end();
        }
        if (req.url === '/gzipped') {
            res.setHeader('content-encoding', 'gzip');
            return res.end(zlib.gzipSync('gzipped body'));
        }
        if (req.url === '/result') {
            res.setHeader('content-encoding', 'br');
            return res.end(zlib.brotliCompressSync('{"done":true}'));
        }
        res.end('ok');
    }));
    const { session } = await createSession({ mode: 'browserless' });
    const moved = await session.request(`${server.baseUrl}/moved`);
    expect(moved.url).toBe(`${server.baseUrl}/gzipped`);
    expect(moved.redirectChain).toEqual([`${server.baseUrl}/moved`]);
    expect(moved.body.toString()).toBe('gzipped body');
    const posted = await session.request(`${server.baseUrl}/form`, {
        method: 'POST',
        body: 'a=1',
        referrer: `${server.baseUrl}/`,
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    });
    expect(JSON.parse(posted.body.toString())).toEqual({ done: true });
    const result = seen.find(x => x.url === '/result');
    expect(result.method).toBe('GET');
    expect(result.rawHeaders.map(x => x.toLowerCase())).not.toContain('content-type');
    expect(seen.find(x => x.url === '/form').body).toBe('a=1');
    const manual = await session.request(`${server.baseUrl}/moved`, { redirect: 'manual' });
    expect(manual.status).toBe(301);
    expect(manual.headers.location).toBe('/gzipped');
});
test('records each request as a session resource', async () => {
    const server = await hero_testing_1.Helpers.runHttpsServer((req, res) => {
        if (req.url === '/start') {
            res.statusCode = 302;
            res.setHeader('location', '/end');
            return res.end();
        }
        res.end('final');
    });
    const { session } = await createSession({ mode: 'browserless' });
    const response = await session.request(`${server.baseUrl}/start`);
    session.db.flush();
    const resources = session.db.resources.all();
    const urls = resources.map(x => x.requestUrl);
    expect(urls).toEqual([`${server.baseUrl}/start`, `${server.baseUrl}/end`]);
    const final = resources.find(x => x.id === response.id);
    expect(final.statusCode).toBe(200);
    expect(final.type).toBe('Document');
    expect(Buffer.from(final.responseData).toString()).toBe('final');
});
test('sends the same TLS ClientHello as the browser', async () => {
    const hellos = [];
    const tlsServer = net.createServer(socket => {
        socket.once('data', data => {
            hellos.push(data);
            socket.destroy();
        });
    });
    await new Promise(resolve => tlsServer.listen(0, resolve));
    hero_testing_1.Helpers.onClose(() => new Promise(resolve => tlsServer.close(resolve)));
    const url = `https://localhost:${tlsServer.address().port}/`;
    const { tab } = await createSession();
    await tab.goto(url).catch(() => null);
    const browserHello = hellos[0];
    expect(browserHello).toBeTruthy();
    const { session } = await createSession({ mode: 'browserless' });
    await expect(session.request(url, { timeoutMs: 5e3 })).rejects.toThrow();
    const directHello = hellos[hellos.length - 1];
    expect(directHello).not.toBe(browserHello);
    expect(summarizeClientHello(directHello)).toEqual(summarizeClientHello(browserHello));
});
test('uses the session upstream proxy', async () => {
    const server = await hero_testing_1.Helpers.runHttpsServer((req, res) => res.end('through the proxy'));
    const proxyServer = http.createServer();
    const proxy = (0, proxy_1.createProxy)(proxyServer);
    let connects = 0;
    proxy.on('connect', () => (connects += 1));
    await new Promise(resolve => proxy.listen(0, resolve));
    proxy.unref();
    hero_testing_1.Helpers.onClose(() => new Promise(resolve => proxyServer.close(resolve)));
    const upstreamProxyUrl = `http://localhost:${proxy.address().port}`;
    const { session } = await createSession({ mode: 'browserless', upstreamProxyUrl });
    const response = await session.request(`${server.baseUrl}/`);
    expect(response.body.toString()).toBe('through the proxy');
    expect(connects).toBeGreaterThanOrEqual(1);
});
test('request helpers follow Chrome', () => {
    expect((0, DirectRequests_1.getAcceptLanguage)('en-US')).toBe('en-US');
    expect((0, DirectRequests_1.getAcceptLanguage)('de-DE,de,en-US,en')).toBe('de-DE,de;q=0.9,en-US;q=0.8,en;q=0.7');
    const page = new URL('https://www.example.com/a/b?c=1#hash');
    expect((0, DirectRequests_1.getReferer)(page, new URL('https://www.example.com/x'))).toBe('https://www.example.com/a/b?c=1');
    expect((0, DirectRequests_1.getReferer)(page, new URL('https://api.example.com/x'))).toBe('https://www.example.com/');
    expect((0, DirectRequests_1.getReferer)(page, new URL('http://www.example.com/x'))).toBeUndefined();
    const chain = (...urls) => urls.map(x => new URL(x));
    expect((0, DirectRequests_1.getFetchSite)('navigate', null, chain('https://a.com/', 'https://b.com/'))).toBe('none');
    expect((0, DirectRequests_1.getFetchSite)('fetch', 'https://www.a.com', chain('https://api.a.com/'))).toBe('same-site');
    expect((0, DirectRequests_1.getFetchSite)('fetch', 'https://www.a.com', chain('https://b.com/', 'https://www.a.com/'))).toBe('cross-site');
    expect((0, DirectRequests_1.getSameSiteContext)('navigate', 'GET', 'https://b.com', chain('https://a.com/'))).toBe('lax');
    expect((0, DirectRequests_1.getSameSiteContext)('navigate', 'POST', 'https://b.com', chain('https://a.com/'))).toBe('none');
    expect((0, DirectRequests_1.getSameSiteContext)('fetch', 'GET', 'https://x.a.com', chain('https://a.com/'))).toBe('strict');
});
/** Cipher suites and extension types of a TLS ClientHello, without GREASE values. */
function summarizeClientHello(record) {
    const isGrease = (value) => (value & 0x0f0f) === 0x0a0a;
    let offset = 5 + 4; // record header + handshake header
    offset += 2 + 32; // client version + random
    offset += 1 + record[offset]; // session id
    const cipherLength = record.readUInt16BE(offset);
    offset += 2;
    const ciphers = [];
    for (let i = 0; i < cipherLength; i += 2) {
        const cipher = record.readUInt16BE(offset + i);
        if (!isGrease(cipher))
            ciphers.push(cipher);
    }
    offset += cipherLength;
    offset += 1 + record[offset]; // compression methods
    const extensionsEnd = offset + 2 + record.readUInt16BE(offset);
    offset += 2;
    const extensions = [];
    while (offset + 4 <= extensionsEnd && offset + 4 <= record.length) {
        const type = record.readUInt16BE(offset);
        const length = record.readUInt16BE(offset + 2);
        if (!isGrease(type))
            extensions.push(type);
        offset += 4 + length;
    }
    // Chrome shuffles extension order on every connection
    return { ciphers, extensions: extensions.sort((a, b) => a - b) };
}
//# sourceMappingURL=directRequests.test.js.map