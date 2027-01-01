import { EventEmitter } from 'node:events';
import { Helpers } from '@stag-org/hero-testing';
import Core, { Session } from '../index';

afterEach(Helpers.afterEach);
afterEach(() => vi.restoreAllMocks());
afterAll(Helpers.afterAll);

async function setup() {
  const core = new Core({ disableSessionPersistence: true });
  Helpers.onClose(core.close);
  await core.start();
  const connection = core.addConnection();
  const { sessionId } = await connection.createSession({ mode: 'browserless' });
  const session = Session.get(sessionId)!;
  return { session, connection, core };
}

test('closing a tab preserves its completed results without duplicating active tabs', async () => {
  const { session } = await setup();
  const first = { outcome: 'timeout', detectedAt: 1 };
  const second = { outcome: 'failed', detectedAt: 2 };
  const tabs = [first, second].map((result, i) => {
    const tab = Object.assign(new EventEmitter(), {
      id: i + 1,
      page: {},
      challenges: { results: [result] },
    });
    (session as any).registerTab(tab);
    return tab;
  });
  expect(session.getSummary().challenges?.total).toBe(2);
  tabs[0].emit('close');
  const oneLeft = session.getSummary().challenges;
  tabs[1].emit('close');
  expect(oneLeft).toMatchObject({ total: 2, failed: 1, timeout: 1 });
  expect(session.getSummary().challenges?.results).toEqual([first, second]);
  expect(session.tabsById.size).toBe(0);
});
