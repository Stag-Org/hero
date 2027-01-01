import { Hero, Helpers } from '@stag-org/hero-testing';

afterEach(Helpers.afterEach);
afterAll(Helpers.afterAll);

test('fetch and Request post the original bytes to a local page', async () => {
  const server = await Helpers.runKoaServer();
  server.get('/', ctx => {
    ctx.body = 'local';
  });
  server.post('/echo', async ctx => {
    const chunks: Buffer[] = [];
    for await (const chunk of ctx.req) chunks.push(chunk);
    ctx.body = [...Buffer.concat(chunks)];
  });
  const hero = new Hero();
  Helpers.needsClosing.push(hero);
  await hero.goto(server.baseUrl);
  const url = `${server.baseUrl}/echo`;
  const body = Buffer.from([0, 128, 255]);
  const direct = await hero.fetch(url, { method: 'POST', body });
  const request = new hero.Request(url, { method: 'POST', body: Uint8Array.from(body) });
  const viaRequest = await hero.fetch(request);
  expect([await direct.json(), await viaRequest.json()]).toEqual([[...body], [...body]]);
});
