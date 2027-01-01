import { randomUUID } from 'node:crypto';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import startHttpServer from '../lib/httpServer';
async function setup(close: () => Promise<void>) {
  const token = randomUUID();
  const tab = { tabId: 1, url: 'https://example.test/' };
  const http = await startHttpServer({
    token,
    createHero: () =>
      ({ sessionId: Promise.resolve('test'), activeTab: tab, tabs: [tab], close }) as any,
  });
  const headers = { authorization: 'Bearer ' + token };
  const client = new Client({ name: 'local-test', version: '1' });
  const transport = new StreamableHTTPClientTransport(new URL(http.url), {
    requestInit: { headers },
  });
  await client.connect(transport);
  await client.callTool({ name: 'list_tabs', arguments: {} });
  return { http, client, transport, headers };
}
test('closed sessions return 404 while uninitialized requests still return 400', async () => {
  const { http, client, transport, headers } = await setup(async () => {});
  try {
    const id = transport.sessionId!;
    await transport.terminateSession();
    const status = async (extra: Record<string, string>) => {
      const response = await fetch(http.url, { headers: { ...headers, ...extra } });
      await response.text();
      return response.status;
    };
    expect(await status({})).toBe(400);
    expect(await status({ 'mcp-session-id': id })).toBe(404);
  } finally {
    await client.close();
    await http.close();
  }
});
test('HTTP close waits for browser persistence', async () => {
  let release!: () => void;
  const wait = new Promise<void>(r => {
    release = r;
  });
  let saved = false;
  const { http, client } = await setup(async () => {
    await wait;
    saved = true;
  });
  let finished = false;
  const shutdown = http.close().then(() => {
    finished = true;
  });
  try {
    await new Promise(resolve => setTimeout(resolve, 50));
    expect(finished).toBe(false);
    release();
    await shutdown;
    expect(saved).toBe(true);
  } finally {
    release();
    await shutdown;
    await client.close();
  }
});
test('a failed browser close is reported to the HTTP owner', async () => {
  const { http, client } = await setup(async () => {
    throw new Error('save failed');
  });
  try {
    await expect(http.close()).rejects.toThrow('save failed');
  } finally {
    await client.close();
  }
});
