import { EventEmitter } from 'node:events';
import TabChallenges from '../lib/challenges/TabChallenges';

function setup(handler?: () => Promise<any>) {
  const tab = Object.assign(new EventEmitter(), {
    isClosing: false,
    mainFrameId: 1,
    session: {
      commands: { lastId: 1 },
      db: { challenges: { insertDetected: vi.fn(), insertResolved: vi.fn() } },
    },
  });
  const waits: any = new TabChallenges(
    tab as any,
    () => [],
    () => handler,
    { createChild: () => ({ info: vi.fn() }) } as any,
  );
  waits.active = {
    detectedAt: 1,
    vendor: 'fixture',
    kind: 'interstitial',
    url: 'https://example.test/start',
    documentResourceId: 1,
  };
  waits.lastMainDocument = { id: 1 };
  waits.getDetectionInput = async () => ({ document: waits.lastMainDocument });
  return { tab, waits };
}
function bounded(p: Promise<any>) {
  return Promise.race([p, new Promise(resolve => setTimeout(() => resolve('pending'), 150))]);
}
test('a replaced wait retrieves its own earlier result without awaiting itself', async () => {
  const { waits } = setup(async () => {
    waits.results.push({ detectedAt: 1, outcome: 'failed' }, { detectedAt: 2, outcome: 'failed' });
    waits.active = { detectedAt: 3 };
  });
  expect(await bounded(waits.waitForChallenge({ timeoutMs: 50 }))).toEqual({
    detectedAt: 1,
    outcome: 'failed',
  });
});
test('a new document drops unattended stale state', async () => {
  const { waits } = setup();
  await waits.onResource({ id: 2, type: 'Document', response: { statusCode: 200 } });
  expect(waits.active).toBeNull();
  expect(waits.results.some((x: any) => x.outcome === 'passed')).toBe(false);
});
test('an independent subframe result on a new document does not mark the completed document as failed', async () => {
  let release!: () => void;
  const { waits } = setup(
    () =>
      new Promise<void>(resolve => {
        release = resolve;
      }),
  );
  const waiting = waits.waitForChallenge({ timeoutMs: 500 });
  waits.getDetectors = () => [
    { detect: () => ({ vendor: 'fixture', kind: 'widget', frameId: 3 }) },
  ];
  await waits.onResource({
    id: 2,
    url: 'https://example.test/next',
    type: 'Document',
    response: { statusCode: 200 },
  });
  release();
  expect(await bounded(waiting)).toMatchObject({ detectedAt: 1, outcome: 'passed' });
  expect(waits.active.frameId).toBe(3);
});
test('closing during a poll cannot publish a successful result', async () => {
  const { tab, waits } = setup();
  waits.isCleared = async () => {
    tab.isClosing = true;
    return true;
  };
  await expect(waits.waitForChallenge({ timeoutMs: 50 })).rejects.toThrow(/closing/);
  expect(waits.results).toEqual([]);
});
test('a pending callback expires at the caller deadline and its late reply is ignored', async () => {
  let release!: (result: string) => void;
  const { tab, waits } = setup(
    () =>
      new Promise(resolve => {
        release = resolve;
      }),
  );
  const waiting = waits.waitForChallenge({ timeoutMs: 20 });
  const outcome = await bounded(waiting);
  release('passed');
  await waiting;
  expect(outcome).toMatchObject({ outcome: 'timeout' });
  expect(waits.results.map((x: any) => x.outcome)).toEqual(['timeout']);
  expect(tab.listenerCount('close')).toBe(0);
});
test('closing a tab releases a pending callback before it returns', async () => {
  let release!: (result: string) => void;
  const { tab, waits } = setup(
    () =>
      new Promise(resolve => {
        release = resolve;
      }),
  );
  const waiting = waits.waitForChallenge({ timeoutMs: 1000 }).catch((err: Error) => err.message);
  tab.isClosing = true;
  tab.emit('close');
  const result = await bounded(waiting);
  release('passed');
  await waiting;
  expect(result).toMatch(/closing/);
  expect(waits.results).toEqual([]);
});

test('an unattended interstitial passes when the real page of the same site loads', async () => {
  const { waits } = setup();
  await waits.onResource({
    id: 2,
    url: 'https://example.test/start',
    type: 'Document',
    response: { statusCode: 200 },
  });
  expect(waits.active).toBeNull();
  expect(waits.results.map((x: any) => x.outcome)).toEqual(['passed']);
});
test('an unattended interstitial stays active when the site answers with it again', async () => {
  const { waits } = setup();
  waits.getDetectors = () => [{ detect: () => ({ vendor: 'fixture', kind: 'interstitial' }) }];
  const first = waits.active;
  await waits.onResource({
    id: 2,
    url: 'https://example.test/start',
    type: 'Document',
    response: { statusCode: 403 },
  });
  expect(waits.active).toBe(first);
  expect(waits.results).toEqual([]);
});
test('a document that arrives while the tab closes does not reject', async () => {
  const { tab, waits } = setup();
  tab.isClosing = true;
  const document = { id: 2, type: 'Document', response: { statusCode: 200 } };
  await expect(waits.onResource(document)).resolves.toBeUndefined();
  expect(waits.results).toEqual([]);
});
