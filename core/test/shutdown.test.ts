import ShutdownHandler from '@stag-org/commons/lib/ShutdownHandler';
import { Helpers } from '@stag-org/hero-testing/index';
import Core from '../index';

afterEach(Helpers.afterEach);
afterAll(Helpers.afterAll);

const errorEvents = ['uncaughtExceptionMonitor', 'unhandledRejection'];
const processEvents: NodeJS.EventEmitter = process;

function coreShutdownCallbacks(): number {
  const registered: { fn: unknown }[] = (ShutdownHandler as any).onShutdownFns;
  return registered.filter(x => x.fn === Core.shutdown).length;
}

// Core only installs its process error listeners outside tests
function startOutsideTestEnv(): Promise<Core> {
  const nodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  try {
    // registerSignals runs before Core.start's first await
    return Core.start();
  } finally {
    process.env.NODE_ENV = nodeEnv;
  }
}

// Core's shutdown state is static, and ShutdownHandler runs once per process: keep this test first
it('shuts down a restarted Core from the shutdown handler (#206)', async () => {
  const listenersBefore = errorEvents.map(event => processEvents.listeners(event));
  try {
    await startOutsideTestEnv();
    expect(coreShutdownCallbacks()).toBe(1);
    await Core.shutdown();
    expect(Core.instances.length).toBe(0);

    const restarted = await startOutsideTestEnv();
    Helpers.onClose(restarted.close);
    expect(coreShutdownCallbacks()).toBe(1);
    errorEvents.forEach((event, i) => {
      expect(processEvents.listenerCount(event)).toBe(listenersBefore[i].length + 1);
    });

    await ShutdownHandler.run();
    expect(Core.instances.length).toBe(0);
  } finally {
    errorEvents.forEach((event, i) => {
      for (const listener of processEvents.listeners(event)) {
        if (!listenersBefore[i].includes(listener)) processEvents.off(event, listener as any);
      }
    });
  }
});

it('leaves no instance after an explicit shutdown, including after a restart (#206)', async () => {
  const cores = [new Core(), new Core(), new Core(), new Core()];
  Helpers.onClose(() => Promise.all(cores.map(x => x.close())));
  await Core.shutdown();
  expect(Core.instances.length).toBe(0);

  cores.push(await Core.start());
  await Core.shutdown();
  expect(Core.instances.length).toBe(0);

  cores.push(await Core.start());
  await Promise.all([Core.shutdown(), Core.shutdown()]);
  expect(Core.instances.length).toBe(0);
});
