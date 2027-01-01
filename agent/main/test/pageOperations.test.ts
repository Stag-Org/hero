import { TestLogger } from '@stag-org/unblocked-agent-testing/index';
import ProtocolError from '../errors/ProtocolError';
import Frame from '../lib/Frame';
import Interactor from '../lib/Interactor';
import { JsPath } from '../lib/JsPath';

test('numeric lookups cannot become their own source and cyclic history terminates', () => {
  const paths = new JsPath({} as Frame, TestLogger.forTest(module));
  paths['recordExecResult']([1], {
    nodePointer: { id: 1, iterableIsNodePointers: true, iterableItems: [{ id: 1 }, { id: 2 }] },
  } as any);
  expect(paths['getJsPathHistoryForNode'](1)).toEqual([]);
  expect(paths['getJsPathHistoryForNode'](2)).toEqual([{ nodeId: 2, jsPath: [1, '1'] }]);
  paths['recordExecResult']([2, 'parentNode'], { nodePointer: { id: 1 } } as any);
  expect(paths['getJsPathHistoryForNode'](1).map(x => x.nodeId)).toEqual([2, 1]);
});

function failingMainFrame(message: string) {
  const error = new ProtocolError(undefined, 'Runtime.evaluate', {
    code: -32000,
    message,
    data: null,
  });
  let calls = 0;
  const frame = {
    page: {} as { mainFrame?: unknown },
    evaluate: Frame.prototype.evaluate,
    runPendingNewDocumentScripts: async () => {},
    resetContextIds() {},
    waitForContextId: async () => calls + 1,
    devtoolsSession: {
      send: async () => {
        calls += 1;
        if (calls > 5) throw new Error('retry limit exceeded');
        throw error;
      },
    },
  };
  frame.page.mainFrame = frame;
  return { frame, error, calls: () => calls };
}

test('a serialization error never replays the expression', async () => {
  const { frame, error, calls } = failingMainFrame('Object reference chain is too long');
  await expect(frame.evaluate('x++', { retriesWaitingForLoad: 3 })).rejects.toBe(error);
  expect(calls()).toBe(1);
});

test('a new context on each attempt cannot replenish the retry budget', async () => {
  for (const retries of [undefined, 0, 2]) {
    const { frame, calls } = failingMainFrame('Cannot find context with specified id');
    await expect(frame.evaluate('1', { retriesWaitingForLoad: retries })).rejects.toThrow(
      /context/,
    );
    expect(calls()).toBe((retries ?? 1) + 1);
  }
});

test('failed viewport initialization can be retried and successful initialization is reused', async () => {
  let attempts = 0;
  const interactor = {
    frame: { page: {} },
    initialize: Interactor.prototype.initialize,
    async initializeViewport() {
      attempts += 1;
      if (attempts === 1) throw new Error('no viewport');
    },
  };
  const first = await Promise.allSettled([interactor.initialize(), interactor.initialize()]);
  expect(first.map(x => x.status)).toEqual(['rejected', 'rejected']);
  await interactor.initialize();
  await interactor.initialize();
  expect(attempts).toBe(2);
});
