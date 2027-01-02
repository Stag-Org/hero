import { Helpers, Hero } from '@stag-org/hero-testing';
import { ITestKoaServer } from '@stag-org/hero-testing/helpers';
import { Session } from '@stag-org/hero-core';

// pageErrors is off by default: it switches on Chrome's Runtime domain, which a page can notice (#38)
let koaServer: ITestKoaServer;
beforeAll(async () => {
  koaServer = await Helpers.runKoaServer();
  koaServer.get('/error', ctx => {
    // Chrome formats a logged error's stack only while a client has the Runtime domain on
    ctx.body = `<body><script>
      window.stackFormats = 0;
      Error.prepareStackTrace = (error, frames) => {
        window.stackFormats += 1;
        return String(error);
      };
      console.info(new Error('logged'));
      setTimeout(() => { throw new Error('uncaught'); }, 0);
      Promise.reject(new Error('rejected'));
    </script></body>`;
  });
});
afterAll(Helpers.afterAll);
afterEach(Helpers.afterEach);

async function load(options: { pageErrors?: boolean }) {
  const hero = new Hero(options);
  Helpers.needsClosing.push(hero);
  await hero.goto(`${koaServer.baseUrl}/error`);
  await hero.waitForPaintingStable();
  await new Promise(resolve => setTimeout(resolve, 500));
  const stackFormats = await hero.getJsValue('window.stackFormats', { world: 'main' });
  const { db } = Session.get(await hero.sessionId)!;
  await db.flush();
  return {
    stackFormats,
    errors: db.pageLogs.all().filter(x => x.type === 'events.page-error'),
    runtimeEnables: db.devtoolsMessages.all().filter(x => x.method === 'Runtime.enable'),
  };
}

test('a page can not see that Hero drives it by default', async () => {
  const { stackFormats, runtimeEnables, errors } = await load({});
  expect(runtimeEnables).toEqual([]);
  expect(stackFormats).toBe(0);
  expect(errors).toEqual([]);
});

test('pageErrors records uncaught page errors', async () => {
  const { errors } = await load({ pageErrors: true });
  const messages = errors.map(x => x.message).join('\n');
  expect(messages).toContain('uncaught');
  expect(messages).toContain('rejected');
});
