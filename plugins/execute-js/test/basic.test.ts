import { LocationStatus } from '@stag-org/hero';
import { Helpers, Hero } from '@stag-org/hero-testing';
import Core from '@stag-org/hero-core';
import { ITestKoaServer } from '@stag-org/hero-testing/helpers';
import ExecuteJsPlugin from '@stag-org/execute-js-plugin';
import ExecuteJsCorePlugin from '../lib/CorePlugin';

let koaServer: ITestKoaServer;
beforeAll(async () => {
  Core.use(ExecuteJsCorePlugin);
  Core.allowDynamicPluginLoading = false;
  koaServer = await Helpers.runKoaServer();
  Helpers.onClose(() => {
    koaServer.close();
  }, true);
});

afterAll(Helpers.afterAll);
afterEach(Helpers.afterEach);

test('it should run function in browser and return response', async () => {
  koaServer.get('/test1', ctx => {
    ctx.body = `<body>
<script>
    window.testRun = function() {
      return 'ItWorks';
    }
</script>
</body>`;
  });

  const hero = new Hero();
  Helpers.onClose(() => hero.close());
  hero.use(ExecuteJsPlugin);

  await hero.goto(`${koaServer.baseUrl}/test1`);
  await hero.activeTab.waitForLoad(LocationStatus.DomContentLoaded);
  const response = await hero.executeJs({ world: 'main' }, () => {
    // @ts-ignore
    return window.testRun();
  });
  expect(response).toEqual('ItWorks');
  await hero.close();
});

test('it can pass parameters and get results', async () => {
  koaServer.get('/test2', ctx => {
    ctx.body = `<body>
<script>
    window.testRun = function(num) {
      return num + 1;
    }
</script>
</body>`;
  });

  // the session default applies when a call doesn't name a world
  const hero = new Hero({ defaultJsWorld: 'main' });
  Helpers.onClose(() => hero.close());
  hero.use(ExecuteJsPlugin);

  await hero.goto(`${koaServer.baseUrl}/test2`);
  await hero.activeTab.waitForLoad(LocationStatus.DomContentLoaded);
  const response = await hero.executeJs(num => {
    // @ts-ignore
    return window.testRun(num);
  }, 1);
  expect(response).toEqual(2);
  await hero.close();
});

test('it should run function in iframe', async () => {
  koaServer.get('/iframe-host', ctx => {
    ctx.body = `<body>
<h1>Iframe page</h1>
<iframe src="/iframe" id="iframe"></iframe>
<script>
    window.testFunc = function() {
      return "page";
    }
</script>
</body>`;
  });
  koaServer.get('/iframe', ctx => {
    ctx.body = `<body>
<script>
    window.testFunc = function() {
      return "iframe";
    }
</script>
</body>`;
  });

  const hero = new Hero();
  Helpers.onClose(() => hero.close());
  hero.use(ExecuteJsPlugin);

  await hero.goto(`${koaServer.baseUrl}/iframe-host`);
  await hero.waitForPaintingStable();

  const iframe = (await hero.getFrameEnvironment(hero.document.querySelector('iframe')))!;
  await iframe.waitForLoad(LocationStatus.DomContentLoaded);

  await expect(
    iframe.executeJs({ world: 'main' }, () => {
      // @ts-ignore
      return window.testFunc();
    }),
  ).resolves.toBe('iframe');
  await expect(
    hero.activeTab.executeJs({ world: 'main' }, () => {
      // @ts-ignore
      return window.testFunc();
    }),
  ).resolves.toBe('page');
  await expect(
    hero.executeJs({ world: 'main' }, () => {
      // @ts-ignore
      return window.testFunc();
    }),
  ).resolves.toBe('page');
  await hero.close();
});

test('it runs in the isolated world by default, out of sight of the page', async () => {
  koaServer.get('/isolated', ctx => {
    ctx.body = `<body>
<div id="target">from the DOM</div>
<script>
    window.testRun = function() {
      return 'ItWorks';
    }
    window.stringifyCalls = 0;
    const stringify = JSON.stringify;
    JSON.stringify = function (...args) {
      window.stringifyCalls += 1;
      return stringify.apply(this, args);
    }
</script>
</body>`;
  });

  const hero = new Hero();
  Helpers.onClose(() => hero.close());
  hero.use(ExecuteJsPlugin);

  await hero.goto(`${koaServer.baseUrl}/isolated`);
  await hero.activeTab.waitForLoad(LocationStatus.DomContentLoaded);

  // same DOM, own globals
  await expect(
    hero.executeJs(() => {
      return JSON.stringify([document.querySelector('#target')!.textContent]);
    }),
  ).resolves.toBe('["from the DOM"]');
  await expect(hero.getJsValue('window.stringifyCalls', { world: 'main' })).resolves.toBe(0);
  await expect(
    hero.executeJs(() => {
      // @ts-ignore
      return typeof window.testRun;
    }),
  ).resolves.toBe('undefined');

  // the page's replaced JSON.stringify runs only when asked for the main world
  await hero.executeJs({ world: 'main' }, () => JSON.stringify([1]));
  await expect(hero.getJsValue('window.stringifyCalls', { world: 'main' })).resolves.toBe(1);

  // a page global read from the isolated world says how to reach it
  await expect(
    hero.executeJs(() => {
      // @ts-ignore
      return testRun();
    }),
  ).rejects.toThrow('{ world: "main" }');
  await hero.close();
});

test('preserves an error field on successful values', async () => {
  const value = { error: 'invalid input', status: 422 };
  const plugin = Object.create(ExecuteJsCorePlugin.prototype);
  plugin.logger = { error: vi.fn() };
  const frame = { evaluate: async () => value };
  await expect(
    plugin.onClientCommand({ frame }, { world: 'main', fnSerialized: 'value' }),
  ).resolves.toEqual(value);
});

test('executeJs accepts object methods and async arrows', async () => {
  const hero = new Hero();
  Helpers.onClose(() => hero.close());
  hero.use(ExecuteJsPlugin);
  await hero.goto(koaServer.baseUrl);
  const operations = {
    add(x: number) {
      return x + 1;
    },
    async twice(x: number) {
      return x * 2;
    },
  };
  expect(await hero.executeJs(operations.add, 2)).toBe(3);
  expect(await hero.executeJs(operations.twice, 3)).toBe(6);
  expect(await hero.executeJs(async (x: number) => x * 3, 3)).toBe(9);
});
