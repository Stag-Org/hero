import { LocationStatus } from '@stag-org/hero';
import { Helpers, Hero } from '@stag-org/hero-testing';
import Core from '@stag-org/hero-core';
import { ITestKoaServer } from '@stag-org/hero-testing/helpers';
import ExecuteJsPlugin from '@stag-org/execute-js-plugin';

let koaServer: ITestKoaServer;
beforeAll(async () => {
  koaServer = await Helpers.runKoaServer();
  Helpers.onClose(() => {
    koaServer.close();
  }, true);
});

afterAll(Helpers.afterAll);
afterEach(Helpers.afterEach);

test('it should load a dependency not registered through Core.use when allowDynamicPluginLoading = true', async () => {
  koaServer.get('/test2', ctx => {
    ctx.body = `<body>
<script>
    window.testRun = function() {
      return 'ItWorks';
    }
</script>
</body>`;
  });

  Core.allowDynamicPluginLoading = true;
  const hero = new Hero();
  Helpers.onClose(() => hero.close(), true);
  hero.use(ExecuteJsPlugin);

  await hero.goto(`${koaServer.baseUrl}/test2`);
  await hero.activeTab.waitForLoad(LocationStatus.DomContentLoaded);
  // @ts-ignore
  const response = await hero.executeJs({ world: 'main' }, () => {
    // @ts-ignore
    return window.testRun();
  });
  expect(response).toEqual('ItWorks');
  await hero.close();
  Core.allowDynamicPluginLoading = false;
});

test('it should fail if dependency not registered and allowDynamicPluginLoading = false', async () => {
  Core.allowDynamicPluginLoading = false;
  const hero = new Hero();
  Helpers.onClose(() => hero.close(), true);
  hero.use(ExecuteJsPlugin);

  await expect(hero.goto(`${koaServer.baseUrl}/test2`)).rejects.toThrow(
    'This Hero Core only loads the plugins registered on it',
  );
  await hero.close();
});
