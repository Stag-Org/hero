import { AddressInfo, createServer } from 'net';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { Helpers, Hero } from '@stag-org/hero-testing';
import { ITestKoaServer } from '@stag-org/hero-testing/helpers';
import { Session } from '@stag-org/hero-core';
import { createPromise } from '@stag-org/commons/lib/utils';
import { Dns, IDnsEntry } from '@stag-org/unblocked-agent-mitm/lib/Dns';
import createHeroMcpServer from '../lib/createServer';
import startHttpServer from '../lib/httpServer';
import HeroMcpSession, { IHeroMcpOptions } from '../lib/HeroMcpSession';
import { htmlToMarkdown, pageToMarkdown } from '../lib/markdown';

let koaServer: ITestKoaServer;
let baseUrl: string;
let port: number;

function resolveInHeroDns(host: string): void {
  const entry = createPromise<IDnsEntry>();
  entry.resolve({ aRecords: [{ ip: '127.0.0.1', expiry: new Date(Date.now() + 3600e3) }] });
  Dns.dnsEntries.set(host, entry);
}

const articleHtml = `<html><head><title>Fixture article</title></head><body>
<header><nav><a href="/">Home</a> <a href="/about">About</a></nav></header>
<main>
  <article>
    <h1>The fixture article</h1>
    <p>Hero reads this <strong>article</strong> for a model. It has enough text to be the main content of the page,
    more than the navigation and the footer together, so the main-content pick chooses it.</p>
    <h2>Prices</h2>
    <table>
      <thead><tr><th>Plan</th><th>Price</th></tr></thead>
      <tbody><tr><td>Basic</td><td>$5</td></tr><tr><td>Pro</td><td>$20</td></tr></tbody>
    </table>
    <ul><li>First point</li><li>Second point</li></ul>
    <p class="hidden" style="display:none">Hidden text must not appear</p>
    <p><a id="next" href="/next">Next page</a></p>
  </article>
</main>
<footer>Footer text</footer>
<script>window.pageSecret = 'not in markdown';</script>
</body></html>`;

beforeAll(async () => {
  koaServer = await Helpers.runKoaServer();
  port = (koaServer.server.address() as AddressInfo).port;
  baseUrl = koaServer.baseUrl;
  resolveInHeroDns('denied.test');
  resolveInHeroDns('denied.test.');
  resolveInHeroDns('allowed.test');
  koaServer.get('/article', ctx => {
    ctx.body = articleHtml;
  });
  koaServer.get('/next', ctx => {
    ctx.body = `<html><head><title>Second page</title></head><body><main><h1>Second page</h1>
      <p>You followed the link.</p><a href="/article">Back to the article</a></main></body></html>`;
  });
  koaServer.get('/form', ctx => {
    // blockKeys: the page cancels key presses on the select, so the arrow keys can't change it
    const blockKeys = ctx.query.blockKeys
      ? `size.addEventListener('keydown', e => e.preventDefault());`
      : '';
    ctx.body = `<html><body>
      <label for="q">Search</label><input id="q" value="old">
      <select id="size"><option value="s">Small</option><option value="m">Medium</option><option value="l">Large</option></select>
      <button id="go" onclick="document.querySelector('#out').textContent = document.querySelector('#q').value + '|' + document.querySelector('#size').value + '|' + event.isTrusted">Go</button>
      <div id="out"></div>
      <div id="events"></div>
      <script>
        const size = document.querySelector('#size');
        const events = document.querySelector('#events');
        for (const type of ['input', 'change']) {
          size.addEventListener(type, e => (events.textContent += type + ':' + e.isTrusted + ' '));
        }
        ${blockKeys}
      </script>
    </body></html>`;
  });
  koaServer.get('/shifting', ctx => {
    ctx.body = `<html><body><div id="list"><a href="/next">Target link</a></div>
      <div id="out"></div>
      <script>
        window.addEventListener('message', () => {
          const decoy = document.createElement('a');
          decoy.href = '/article';
          decoy.textContent = 'Decoy inserted later';
          document.querySelector('#list').prepend(decoy, document.createElement('br'));
        });
      </script></body></html>`;
  });
  koaServer.get('/big', ctx => {
    const paragraphs = Array.from(
      { length: 300 },
      (_, i) => `<p>Paragraph ${i} with some filler text that a model does not need in full.</p>`,
    );
    const buttons = Array.from({ length: 20 }, (_, i) => `<button>Button ${i}</button>`);
    ctx.body = `<html><body>${paragraphs.slice(0, 150).join('')}${buttons.join('')}${paragraphs
      .slice(150)
      .join('')}</body></html>`;
  });
  koaServer.get('/leaves', ctx => {
    ctx.body = `<html><body><a href="http://denied.test:${port}/next">Leave</a>
      <a href="http://allowed.test:${port}/next">Stay</a></body></html>`;
  });
  koaServer.get('/to-blob', ctx => {
    ctx.body = `<html><body><script>
      window.addEventListener('message', () => {
        const page = new Blob(['<p>A blob page</p>'], { type: 'text/html' });
        location.href = URL.createObjectURL(page);
      });
    </script></body></html>`;
  });
  koaServer.get('/redirect', ctx => {
    ctx.redirect(String(ctx.query.to));
  });
  koaServer.get('/later', ctx => {
    ctx.body = `<html><head><title>Leaves later</title></head><body><script>
      window.addEventListener('message', () => (location.href = ${JSON.stringify(ctx.query.to)}));
    </script></body></html>`;
  });
  koaServer.get('/login', ctx => {
    ctx.body = `<html><body>
      <label for="user">User</label><input id="user" value="ada">
      <label for="pw">Password</label><input id="pw" type="password" value="initial-pass-value">
    </body></html>`;
  });
});
afterAll(Helpers.afterAll);
afterEach(Helpers.afterEach);

async function connectWithSession(
  options: IHeroMcpOptions = {},
): Promise<{ client: Client; session: HeroMcpSession }> {
  const { server, session } = createHeroMcpServer({ createHero: x => new Hero(x), ...options });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  const client = new Client({ name: 'test', version: '1.0.0' });
  await client.connect(clientTransport);
  Helpers.needsClosing.push({ close: () => client.close() });
  return { client, session };
}

async function connect(options: IHeroMcpOptions = {}): Promise<Client> {
  return (await connectWithSession(options)).client;
}

async function call(client: Client, name: string, args: any = {}): Promise<string> {
  const result = (await client.callTool({ name, arguments: args })) as any;
  const text = result.content
    .map((x: { text?: string; type: string }) => x.text ?? `[${x.type}]`)
    .join('\n');
  if (result.isError) throw new Error(text);
  return text;
}

function refOf(snapshot: string, name: string): number {
  const line = snapshot.split('\n').find(x => x.includes(`"${name}"`) && x.includes('[ref='));
  if (!line) throw new Error(`No ref for ${name} in\n${snapshot}`);
  return Number(line.match(/\[ref=(\d+)]/)![1]);
}

test('an MCP client can list the tools, read a page as Markdown, click a link by ref and read the next page', async () => {
  const client = await connect();
  const { tools } = await client.listTools();
  expect(tools.map(x => x.name).sort()).toEqual(
    [
      'back',
      'click',
      'close',
      'get_cookies',
      'list_tabs',
      'navigate',
      'read_markdown',
      'screenshot',
      'scroll',
      'select',
      'snapshot',
      'switch_tab',
      'type',
      'wait_for',
    ].sort(),
  );

  expect(await call(client, 'navigate', { url: `${baseUrl}/article` })).toContain(
    'Fixture article',
  );
  const markdown = await call(client, 'read_markdown');
  expect(markdown).toContain('# The fixture article');
  expect(markdown).toContain('| Plan | Price |');
  expect(markdown).toContain('| Pro | $20 |');
  expect(markdown).toContain('- First point');
  expect(markdown).toContain(`[Next page](${baseUrl}/next)`);
  expect(markdown).toContain('**article**');
  expect(markdown).not.toContain('Hidden text');
  expect(markdown).not.toContain('Footer text');
  expect(markdown).not.toContain('About');
  expect(markdown).not.toContain('pageSecret');

  const full = await call(client, 'read_markdown', { fullPage: true });
  expect(full).toContain('Footer text');
  expect(full).toContain('[About]');

  const snapshot = await call(client, 'snapshot');
  expect(snapshot).toContain('heading "The fixture article" [level=1]');
  const next = refOf(snapshot, 'Next page');
  expect(await call(client, 'click', { ref: next })).toContain('Second page');
  expect(await call(client, 'read_markdown')).toContain('You followed the link.');

  // a ref from the old page is refused
  await expect(call(client, 'click', { ref: next })).rejects.toThrow('Take a new snapshot');
});

test('a snapshot ref stays valid after an unrelated DOM change', async () => {
  const { client, session } = await connectWithSession();
  await call(client, 'navigate', { url: `${baseUrl}/shifting` });
  const target = refOf(await call(client, 'snapshot'), 'Target link');
  expect(await call(client, 'list_tabs')).toContain('/shifting (active)');
  // post a message from the isolated world: the page's own listener inserts a decoy link before the target
  const hero = await session.getHero();
  await hero.activeTab.getJsValue('window.postMessage("shift", "*")');
  await call(client, 'wait_for', { text: 'Decoy inserted later' });
  const after = await call(client, 'snapshot');
  expect(after.indexOf('Decoy inserted later')).toBeLessThan(after.indexOf('Target link'));
  expect(refOf(after, 'Target link')).toBe(target);

  expect(await call(client, 'click', { ref: target })).toContain('Second page');
});

describe('select', () => {
  test('type and select act on the right elements', async () => {
    const { client, session } = await connectWithSession();

    await call(client, 'navigate', { url: `${baseUrl}/form` });
    const snapshot = await call(client, 'snapshot');
    expect(snapshot).toMatch(/textbox "Search" \[ref=\d+] value="old"/);
    expect(snapshot).toMatch(
      /combobox "" \[ref=\d+] value="Small" options="Small \| Medium \| Large"/,
    );
    const search = refOf(snapshot, 'Search');
    const size = Number(snapshot.match(/combobox "" \[ref=(\d+)]/)![1]);
    await call(client, 'type', { ref: search, text: 'hero mcp' });
    await call(client, 'select', { ref: size, value: 'Large' });
    await call(client, 'click', { ref: refOf(snapshot, 'Go') });
    const hero = await session.getHero();
    expect(await hero.document.querySelector('#out').textContent).toBe('hero mcp|l|true');
    // The page must only see the final choice, never the intermediate Medium.
    expect(await hero.document.querySelector('#events').textContent).toBe(
      'input:false change:false ',
    );
    await expect(call(client, 'select', { ref: size, value: 'Huge' })).rejects.toThrow(
      'Options: Small | Medium | Large',
    );
  });

  test("sets the option by script, and says so, when the keys don't change it", async () => {
    const { client, session } = await connectWithSession();

    await call(client, 'navigate', { url: `${baseUrl}/form?blockKeys=1` });
    const snapshot = await call(client, 'snapshot');
    const size = Number(snapshot.match(/combobox "" \[ref=(\d+)]/)![1]);
    const result = await call(client, 'select', { ref: size, value: 'Medium' });
    expect(result).toContain('the option was set by script');
    const hero = await session.getHero();
    expect(await hero.document.querySelector('#size').value).toBe('m');
    expect(await hero.document.querySelector('#events').textContent).toBe(
      'input:false change:false ',
    );
  });
});

test('a snapshot stays under the size cap and keeps every control', async () => {
  const client = await connect({ maxSnapshotChars: 3000 });
  await call(client, 'navigate', { url: `${baseUrl}/big` });
  const snapshot = await call(client, 'snapshot');
  const outline = snapshot.split('\n\n').slice(1).join('\n\n');
  expect(outline.length).toBeLessThanOrEqual(3000);
  expect(snapshot).toContain('shortened to fit the size limit');
  for (let i = 0; i < 20; i += 1) expect(snapshot).toContain(`button "Button ${i}" [ref=`);
});

test('snapshot and Markdown switch on no DevTools domain', async () => {
  const { client, session } = await connectWithSession();

  await call(client, 'navigate', { url: `${baseUrl}/article` });
  const hero = await session.getHero();
  const coreSession = Session.get(await hero.sessionId)!;
  const enabled = (): Set<string> => {
    coreSession.db.flush();
    return new Set(
      coreSession.db.devtoolsMessages
        .all()
        .filter(x => x.send && x.method?.endsWith('.enable'))
        .map(x => x.method!),
    );
  };
  const before = enabled();
  await call(client, 'snapshot');
  await call(client, 'read_markdown');
  await call(client, 'read_markdown', { fullPage: true });
  const after = enabled();
  expect([...after].filter(x => !before.has(x))).toEqual([]);
  expect(after.has('Accessibility.enable')).toBe(false);
});

test('domain rules and the page budget are enforced', async () => {
  const client = await connect({
    denyDomains: ['denied.test'],
    maxPages: 3,
  });
  await expect(
    call(client, 'navigate', { url: `http://denied.test:${port}/next` }),
  ).rejects.toThrow('not allowed');

  await call(client, 'navigate', { url: `${baseUrl}/leaves` }); // page 1
  let snapshot = await call(client, 'snapshot');
  await expect(call(client, 'click', { ref: refOf(snapshot, 'Leave') })).rejects.toThrow(
    "denied.test, which this server's domain rules don't allow, so it went back",
  );
  snapshot = await call(client, 'snapshot');
  expect(snapshot).toContain('/leaves');

  await call(client, 'click', { ref: refOf(snapshot, 'Stay') }); // page 3 (the denied one counted)
  await expect(call(client, 'navigate', { url: `${baseUrl}/article` })).rejects.toThrow(
    'budget of 3 pages',
  );

  const allowOnly = await connect({ allowDomains: ['allowed.test'] });
  await expect(call(allowOnly, 'navigate', { url: `${baseUrl}/article` })).rejects.toThrow(
    'localhost is not allowed',
  );
  expect(await call(allowOnly, 'navigate', { url: `http://allowed.test:${port}/next` })).toContain(
    'Second page',
  );
});

test('a redirect to a denied host is refused and its page is not read', async () => {
  const client = await connect({ denyDomains: ['denied.test'] });
  const redirect = `http://allowed.test:${port}/redirect?to=${encodeURIComponent(
    `http://denied.test:${port}/next`,
  )}`;
  await expect(call(client, 'navigate', { url: redirect })).rejects.toThrow(
    "denied.test, which this server's domain rules don't allow, so its tab was replaced by a blank one",
  );
  const snapshot = await call(client, 'snapshot');
  expect(snapshot).toContain('(about:blank)');
  expect(snapshot).not.toContain('Second page');
  expect(await call(client, 'read_markdown')).not.toContain('You followed the link');
});

test('back to a denied page is refused', async () => {
  const { client, session } = await connectWithSession({ denyDomains: ['denied.test'] });
  // a denied page in the history, opened outside the tools
  const hero = await session.getHero();
  await hero.goto(`http://denied.test:${port}/next`);
  await hero.goto(`${baseUrl}/article`);
  await expect(call(client, 'back')).rejects.toThrow(
    "denied.test, which this server's domain rules don't allow",
  );
  expect(await call(client, 'snapshot')).not.toContain('Second page');
});

test('a page that goes to a denied host by itself is not read', async () => {
  const { client, session } = await connectWithSession({ denyDomains: ['denied.test'] });
  const to = `http://denied.test:${port}/next`;
  expect(
    await call(client, 'navigate', { url: `${baseUrl}/later?to=${encodeURIComponent(to)}` }),
  ).toContain('Leaves later');
  // the page's own listener navigates
  const hero = await session.getHero();
  await hero.activeTab.getJsValue('window.postMessage("leave", "*")');
  await hero.activeTab.waitForLocation('change');
  await hero.activeTab.waitForPaintingStable();
  await expect(call(client, 'read_markdown')).rejects.toThrow('denied.test');
  expect(await call(client, 'snapshot')).not.toContain('Second page');
});

test('hosts match without case or a trailing dot, and in punycode', async () => {
  const client = await connect({ denyDomains: ['denied.test'] });
  await expect(
    call(client, 'navigate', { url: `http://denied.test.:${port}/next` }),
  ).rejects.toThrow('not allowed');
  await expect(
    call(client, 'navigate', { url: `http://DENIED.Test:${port}/next` }),
  ).rejects.toThrow('not allowed');

  const denied = new HeroMcpSession({ denyDomains: ['Bücher.TEST.'] });
  expect(denied.isDomainAllowed('http://xn--bcher-kva.test/')).toBe(false);
  expect(denied.isDomainAllowed('http://www.bücher.test./')).toBe(false);
  expect(denied.isDomainAllowed('http://buecher.test/')).toBe(true);
  const allowed = new HeroMcpSession({ allowDomains: ['*.Example.COM.'] });
  expect(allowed.isDomainAllowed('http://example.com./')).toBe(true);
  expect(allowed.isDomainAllowed('https://www.EXAMPLE.com/')).toBe(true);
  expect(allowed.isDomainAllowed('https://notexample.com/')).toBe(false);
});

test('only http and https pages are allowed', async () => {
  const { client, session } = await connectWithSession();
  await expect(call(client, 'navigate', { url: 'file:///etc/hosts' })).rejects.toThrow(
    'Only http and https',
  );
  await expect(call(client, 'navigate', { url: 'javascript:alert(1)' })).rejects.toThrow(
    'Only http and https',
  );
  for (const url of [
    'file:///etc/hosts',
    'javascript:alert(1)',
    'data:text/html,hi',
    'about:blank',
    'not a url',
  ]) {
    expect(session.isDomainAllowed(url)).toBe(false);
  }
});

test("a tab opened outside the tools can't be switched to on a page that isn't http or https", async () => {
  const { client, session } = await connectWithSession();
  const hero = await session.getHero();
  const otherTab = await hero.newTab();
  await otherTab.goto(`${baseUrl}/to-blob`);
  // the page's own listener navigates to a blob: URL it made
  await otherTab.getJsValue('window.postMessage("go", "*")');
  await otherTab.waitForLocation('change');
  expect(await otherTab.url).toMatch(/^blob:/);
  await expect(call(client, 'switch_tab', { index: 1 })).rejects.toThrow('blob: is not allowed');
});

test('over HTTP, private network addresses are refused unless the operator allows them', async () => {
  const token = 'a-test-token-that-is-long-enough';
  const http = await startHttpServer({ token, createHero: x => new Hero(x) });
  Helpers.needsClosing.push({ close: () => http.close() });
  const client = new Client({ name: 'test', version: '1.0.0' });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(http.url), {
      requestInit: { headers: { authorization: `Bearer ${token}` } },
    }),
  );
  Helpers.needsClosing.push({ close: () => client.close() });

  await expect(call(client, 'navigate', { url: `${baseUrl}/next` })).rejects.toThrow(
    'localhost is not allowed',
  );
  await expect(call(client, 'navigate', { url: `http://127.0.0.1:${port}/next` })).rejects.toThrow(
    '127.0.0.1 is not allowed',
  );
  const redirect = `http://allowed.test:${port}/redirect?to=${encodeURIComponent(
    `http://127.0.0.1:${port}/next`,
  )}`;
  await expect(call(client, 'navigate', { url: redirect })).rejects.toThrow(
    "127.0.0.1, which this server's domain rules don't allow",
  );

  const blocked = new HeroMcpSession({ allowPrivateNetwork: false });
  for (const host of [
    '169.254.169.254',
    '[fd00:ec2::254]',
    '[::ffff:169.254.169.254]',
    '[::1]',
    '[fe80::1]',
    '10.0.0.1',
    '172.16.0.1',
    '192.168.1.1',
    '100.100.100.200',
    '0.0.0.0',
    '0x7f.1',
    'metadata.google.internal',
    'metadata',
    'app.localhost',
    'printer.local',
  ]) {
    expect([host, blocked.isDomainAllowed(`http://${host}/`)]).toEqual([host, false]);
  }
  for (const host of ['example.com', '8.8.8.8', '172.32.0.1', '[2001:db8::1]']) {
    expect([host, blocked.isDomainAllowed(`http://${host}/`)]).toEqual([host, true]);
  }
  // the default outside the HTTP transport
  expect(new HeroMcpSession().isDomainAllowed('http://127.0.0.1/')).toBe(true);
});

test("Chrome's page for a load that failed can still be read", async () => {
  const resets = createServer(socket => socket.destroy());
  await new Promise<void>(resolve => resets.listen(0, '127.0.0.1', resolve));
  Helpers.needsClosing.push({ close: () => new Promise(resolve => resets.close(resolve)) });
  const client = await connect({ denyDomains: ['denied.test'] });
  const url = `http://127.0.0.1:${(resets.address() as AddressInfo).port}/`;
  await expect(call(client, 'navigate', { url })).rejects.toThrow();
  expect(await call(client, 'snapshot')).toContain('Page: ');
  expect(await call(client, 'read_markdown')).toContain('Source: ');
});

test('a snapshot shows a password field without its value', async () => {
  const client = await connect();
  await call(client, 'navigate', { url: `${baseUrl}/login` });
  let snapshot = await call(client, 'snapshot');
  expect(snapshot).toMatch(/textbox "User" \[ref=\d+] value="ada"/);
  expect(snapshot).toMatch(/textbox "Password" \[ref=\d+] type=password filled/);
  expect(snapshot).not.toContain('initial-pass-value');

  await call(client, 'type', { ref: refOf(snapshot, 'Password'), text: 'typed-pass-value' });
  snapshot = await call(client, 'snapshot');
  expect(snapshot).toMatch(/textbox "Password" \[ref=\d+] type=password filled/);
  expect(snapshot).not.toContain('typed-pass-value');
});

test('the HTTP transport refuses a connection without the token', async () => {
  await expect(startHttpServer({ token: 'short' })).rejects.toThrow('token');
  const token = 'a-test-token-that-is-long-enough';
  const http = await startHttpServer({
    token,
    createHero: x => new Hero(x),
    // the test pages are on localhost
    allowPrivateNetwork: true,
  });
  Helpers.needsClosing.push({ close: () => http.close() });

  const initialize = {
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 't', version: '1' },
    },
  };
  const post = (headers: Record<string, string>): Promise<Response> =>
    fetch(http.url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        ...headers,
      },
      body: JSON.stringify(initialize),
    });
  expect((await post({})).status).toBe(401);
  const malformed = await fetch(http.url, {
    method: 'POST',
    headers: { authorization: 'Bearer ' + token },
    body: '{',
  });
  expect(malformed.status).toBe(400);
  expect(await malformed.json()).toMatchObject({ error: { code: -32700 } });
  expect((await post({ authorization: 'Bearer wrong-token-of-the-same-size!!' })).status).toBe(401);

  const client = new Client({ name: 'test', version: '1.0.0' });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(http.url), {
      requestInit: { headers: { authorization: `Bearer ${token}` } },
    }),
  );
  Helpers.needsClosing.push({ close: () => client.close() });
  const { tools } = await client.listTools();
  expect(tools.find(x => x.name === 'navigate')).toBeTruthy();
  expect(await call(client, 'navigate', { url: `${baseUrl}/next` })).toContain('Second page');
});

test("the server's own Core takes its connection as trusted", async () => {
  // no createHero and no connectionToCore: the session connects to a Core in this process
  const session = new HeroMcpSession({ heroOptions: { mode: 'browserless' } });
  Helpers.needsClosing.push(session);
  const hero = await session.getHero();
  const { core } = Session.get(await hero.sessionId)!;
  expect(core.connections.size).toBeGreaterThan(0);
  for (const connection of core.connections) expect(connection.isTrusted).toBe(true);
});

test('Markdown conversion keeps tables, code and links', () => {
  expect(
    htmlToMarkdown(
      '<h2>Code</h2><pre><code>const a = 1;</code></pre><table><tr><th>A</th></tr><tr><td>1</td></tr></table>',
    ),
  ).toBe('## Code\n\n```\nconst a = 1;\n```\n\n| A |\n| --- |\n| 1 |');
});

test('Markdown lists use one space after the marker and keep numbering', () => {
  expect(
    htmlToMarkdown(
      '<ul><li>a<ul><li>b</li></ul></li><li>c</li></ul><ol start="3"><li>x</li><li>y</li></ol>',
    ),
  ).toBe('- a\n  - b\n- c\n\n3. x\n4. y');
});

test('preserves code whitespace, table data and hard output limits', () => {
  expect(htmlToMarkdown('<pre><span>a</span>\n\n\nb</pre>')).toContain('a\n\n\nb');
  expect(htmlToMarkdown('<table><tr><td>x</td><td>y</td></tr></table>')).toContain('| x | y |');
  for (const limit of [0, 1, 10, 50]) {
    const result = pageToMarkdown({ html: 'a'.repeat(60), title: '', url: '', source: '' }, limit);
    expect(result.length).toBeLessThanOrEqual(limit);
  }
});
