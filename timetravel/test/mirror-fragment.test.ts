import { createSession } from '@stag-org/hero-testing/helpers';
import { Helpers } from '@stag-org/hero-testing';
import { readFileSync } from 'node:fs';
afterAll(Helpers.afterAll);
afterEach(Helpers.afterEach);
async function openLocal() {
  const server = await Helpers.runKoaServer(true);
  server.get('/fixture', ctx => {
    ctx.body = '<body><p>before</p></body>';
  });
  const { tab } = await createSession();
  await tab.goto(server.baseUrl + '/fixture');
  await tab.waitForLoad('DomContentLoaded');
  return tab;
}
import MirrorNetwork from '../lib/MirrorNetwork';
import MirrorPage from '../lib/MirrorPage';
test('an identical URL with a new hash starts a clean replay document', async () => {
  const tab = await openLocal();
  const url = tab.page.mainFrame.url;
  const docs = [url, url + '#next'].map((href, i) => ({
    url: href,
    isMainframe: true,
    paintStartTimestamp: i + 1,
    paintEventIndex: i,
  }));
  const recording = {
    documents: docs,
    paintEvents: docs.map(d => ({ timestamp: d.paintStartTimestamp, changeEvents: [] })),
  };
  const mirror = new MirrorPage(
    new MirrorNetwork({ loadResourceDetails: () => null as any }),
    recording as any,
    false,
    false,
  );
  try {
    await mirror.openInContext(tab.page.browserContext, tab.sessionId);
    await mirror.load(0);
    await mirror.page.mainFrame.evaluate("document.body.id='old'");
    await mirror.load(1);
    expect(await mirror.page.mainFrame.evaluate('[location.href,document.body.id]')).toEqual([
      url + '#next',
      '',
    ]);
  } finally {
    await mirror.close();
  }
});
