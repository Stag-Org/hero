import Hero from '../index';
import MockConnectionToCore from './_MockConnectionToCore';
import { IDomStateAssertions } from '@stag-org/hero-interfaces/IDomState';
import IDomStateListenArgs, { IRawCommand } from '@stag-org/hero-interfaces/IDomStateListenArgs';

const url = 'https://example.test/login';
function setup() {
  const subscriptions: IRawCommand[][] = [];
  const removed: string[] = [];
  const connectionToCore: MockConnectionToCore = new MockConnectionToCore(
    ({ command, args, messageId }) => {
      const meta = { tabId: 1, frameId: 1, sessionId: 'test' };
      if (command === 'Core.createSession') return { responseId: messageId, data: meta };
      if (command === 'Events.removeEventListener') removed.push(String(args![0]));
      if (command === 'Events.addEventListener') {
        const listenerId = String(messageId);
        const records: Record<string, IRawCommand> = (args![2] as IDomStateListenArgs).commands;
        subscriptions.push(Object.values(records));
        const results: Record<string, any> = {};
        for (const [id, [frame, method]] of Object.entries(records)) {
          if (method === 'FrameEnvironment.getUrl') results[id] = url;
          if (method === 'FrameEnvironment.getChildFrameEnvironment')
            results[id] = { id: frame + 1, parentFrameId: frame };
          if (method === 'FrameEnvironment.execJsPath')
            results[id] = { value: { isVisible: frame === 3 } };
        }
        setImmediate(() =>
          connectionToCore.fakeEvent({ meta, listenerId, data: [results] } as any),
        );
        return { responseId: messageId, data: { listenerId } };
      }
      return { responseId: messageId, data: {} };
    },
  );
  const hero = new Hero({ connectionToCore });
  const close = async (): Promise<void> => {
    await hero.close();
    await connectionToCore.disconnect();
  };
  return { hero, subscriptions, removed, close };
}

test('a URL constraint must match before the state can pass', async () => {
  const { hero, close } = setup();
  try {
    const all = () => {};
    expect(await hero.validateState({ url: url + '/other', all })).toBe(false);
    expect(await hero.validateState({ url: /checkout/, all })).toBe(false);
    expect(await hero.validateState({ url, all })).toBe(true);
    const re = /login/g;
    re.lastIndex = 99;
    expect(await hero.validateState({ url: re, all })).toBe(true);
    expect(re.lastIndex).toBe(99);
  } finally {
    await close();
  }
});

test.each(['validate', 'wait'])(
  '%s can follow nested iframe results discovered during evaluation',
  async kind => {
    const { hero, close, subscriptions, removed } = setup();
    try {
      const all = (assert: IDomStateAssertions): void => {
        const frame = hero
          .querySelector('#outer')
          .$contentDocument.querySelector('#inner').$contentDocument;
        assert(frame.querySelector('h1').$isVisible);
      };
      if (kind === 'validate') expect(await hero.validateState({ all })).toBe(true);
      else await hero.waitForState({ all }, { timeoutMs: 500 });
      expect(subscriptions.at(-1)?.map(([id, method]) => [id, method])).toEqual([
        [1, 'FrameEnvironment.getChildFrameEnvironment'],
        [2, 'FrameEnvironment.getChildFrameEnvironment'],
        [3, 'FrameEnvironment.execJsPath'],
      ]);
      expect(removed).toHaveLength(subscriptions.length);
    } finally {
      await close();
    }
  },
);
