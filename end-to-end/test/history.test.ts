import { Hero, Helpers } from '@stag-org/hero-testing';
import { ITestKoaServer } from '@stag-org/hero-testing/helpers';
import { AddressInfo } from 'net';
import { createPromise } from '@stag-org/commons/lib/utils';
import { Dns, IDnsEntry } from '@stag-org/unblocked-agent-mitm/lib/Dns';

let koaServer: ITestKoaServer;
// the same server under the name of another site, which Hero's DNS sends to it
let otherSiteUrl: string;

beforeAll(async () => {
  koaServer = await Helpers.runKoaServer();
  otherSiteUrl = `http://other-site.test:${(koaServer.server.address() as AddressInfo).port}`;
  const dnsEntry = createPromise<IDnsEntry>();
  dnsEntry.resolve({ aRecords: [{ ip: '127.0.0.1', expiry: new Date(Date.now() + 3600e3) }] });
  Dns.dnsEntries.set('other-site.test', dnsEntry);
  koaServer.get('/first', ctx => {
    ctx.body = '<html><body><h1>First</h1></body></html>';
  });
  koaServer.get('/second', ctx => {
    ctx.body = '<html><body><h1>Second</h1></body></html>';
  });
});
afterAll(Helpers.afterAll);
afterEach(Helpers.afterEach);

test('goBack works straight after a goto to another site', async () => {
  const hero = new Hero();
  Helpers.needsClosing.push(hero);
  // goto returns once the page's response arrives, before Chrome puts the new document in place, and
  // Chrome refuses history commands while it does ("Not attached to an active page"). One round hits
  // that only sometimes, so this repeats it.
  for (let i = 0; i < 30; i += 1) {
    await hero.goto(`${otherSiteUrl}/first?round=${i}`);
    await hero.goto(`${koaServer.baseUrl}/second?round=${i}`);
    await expect(hero.goBack()).resolves.toBe(`${otherSiteUrl}/first?round=${i}`);
  }
}, 180e3);
