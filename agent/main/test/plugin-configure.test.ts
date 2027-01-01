import Plugins from '../lib/Plugins';

function profile() {
  return { browserEngine: {} as any, logger: { warn: vi.fn() } as any };
}

function gate() {
  let release!: () => void;
  const promise = new Promise<void>(r => {
    release = r;
  });
  return { promise, release };
}
test.each(['async', 'sync'])('a configure failure (%s) still waits for siblings', async mode => {
  const block = gate();
  const order: string[] = [];
  class Failing {
    static id = 'failing';
    configure() {
      const error = new Error('configure failed');
      if (mode === 'sync') throw error;
      return Promise.reject(error);
    }
  }
  class Other {
    static id = 'sibling';
    async configure() {
      order.push('begin');
      await block.promise;
      order.push('end');
    }
  }
  const config = profile();
  const plugins = new Plugins(config, [Failing, Other] as any);
  const done = plugins.waitForConfigured().then(() => order.push('ready'));
  await new Promise(setImmediate);
  expect(order).toEqual(['begin']);
  block.release();
  await done;
  expect(order).toEqual(['begin', 'end', 'ready']);
  expect(config.logger.warn).toHaveBeenCalledTimes(1);
});
test('all waiters include hooks added while another hook is pending', async () => {
  const a = gate(),
    b = gate();
  const plugins = new Plugins(profile());
  const hooka = { onNewPage: vi.fn(), configure: () => a.promise };
  plugins.hook(hooka);
  const order: string[] = [];
  const first = plugins.waitForConfigured().then(() => order.push('first'));
  const second = plugins.waitForConfigured().then(() => order.push('second'));
  await new Promise(setImmediate);
  expect(order).toEqual([]);
  const hookb = { onNewPage: vi.fn(), configure: () => b.promise };
  plugins.hook(hookb);
  a.release();
  await new Promise(setImmediate);
  expect(order).toEqual([]);
  b.release();
  await Promise.all([first, second]);
  expect(order.sort()).toEqual(['first', 'second']);
  await plugins.waitForConfigured();
});
