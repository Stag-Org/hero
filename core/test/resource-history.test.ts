import { EventEmitter } from 'node:events';
import Session from '../lib/Session';
import Tab from '../lib/Tab';

function setup(resources: any[] = []) {
  const events = new EventEmitter();
  const writes: number[] = [];
  const session = {
    commands: { lastId: 11, history: [{ id: 10 }, { id: 11 }] },
    resources: { getForTab: () => resources },
    db: {
      resources: {
        insert: () => {},
        updateSeenAtCommandId: (id: number) => writes.push(id),
        updateReceivedTime: () => {},
      },
    },
    tabsById: new Map(),
  };
  const tab = Object.assign(Object.create(Tab.prototype), {
    session,
    page: { tabId: 1 },
    waitTimeouts: [],
    on: events.on.bind(events),
    off: events.off.bind(events),
    emit: events.emit.bind(events),
  });
  session.tabsById.set(1, tab);
  return { tab, session, writes, events };
}
function item(id: number, receivedAtCommandId: number) {
  return { id, tabId: 1, url: `https://example.test/${id}`, type: 'Fetch', receivedAtCommandId };
}
test('a first lookup cannot make an old resource recent', async () => {
  const { tab, writes } = setup([item(1, 2)]);
  expect(await tab.findResource({}, { sinceCommandId: 8 })).toBeNull();
  expect(await tab.findResources({}, { sinceCommandId: 8 })).toEqual([]);
  expect(writes).toEqual([]);
});
test('the default wait starts at the preceding command, not an older unseen load', async () => {
  const { tab, writes } = setup([item(1, 2), item(2, 10)]);
  const results = await tab.waitForResources({}, { timeoutMs: 50 });
  expect(results.map((resource: { id: number }) => resource.id)).toEqual([2]);
  expect(writes).toEqual([2]);
});
test('a wait considers resources from its starting command, without consuming nonmatches', async () => {
  const a = item(1, 10);
  const b = item(2, 11);
  const { tab, session, writes } = setup([a, b]);
  expect(await tab.waitForResources({ url: /\/1$/ }, { timeoutMs: 50 })).toEqual([a]);
  expect(writes).toEqual([1]);
  session.commands.history.push({ id: 12 });
  session.commands.lastId = 12;
  expect(
    await tab.waitForResources({ url: /\/2$/ }, { timeoutMs: 50, throwIfTimeout: false }),
  ).toEqual([b]);
});
test('a fresh wait does not return an already delivered resource by default', async () => {
  const a = item(1, 11);
  const { tab, session } = setup([a]);
  expect(await tab.waitForResources({}, { timeoutMs: 50 })).toEqual([a]);
  session.commands.history.push({ id: 12 });
  session.commands.lastId = 12;
  expect(await tab.waitForResources({}, { timeoutMs: 15, throwIfTimeout: false })).toEqual([]);
  expect(await tab.findResource({}, { sinceCommandId: 10 })).toEqual(a);
});
test('a browser-only load wakes a live wait exactly once', async () => {
  const { tab, session, events } = setup();
  const resource = item(1, 11);
  const received: unknown[] = [];
  events.on('resource', r => received.push(r));
  const pending = tab.waitForResources({ type: 'Fetch' }, { timeoutMs: 50, throwIfTimeout: false });
  (Session.prototype as any).onResource.call(session, {
    tabId: 1,
    type: 'browser-loaded',
    resource,
    requestProcessingDetails: {},
  });
  (Session.prototype as any).onBrowserLoadedResource.call(session, {
    resourceId: 1,
    browserLoadedTime: 100,
  });
  expect(await pending).toEqual([resource]);
  expect(received).toEqual([resource]);
});
test('intercepted loads and incomplete requests stay silent', () => {
  const { events, session } = setup();
  let count = 0;
  events.on('resource', () => count++);
  for (const type of ['browser-loaded', 'mitm-response', 'mitm-request', 'browser-error']) {
    (Session.prototype as any).onResource.call(session, {
      tabId: 1,
      type,
      resource: item(1, 11),
      requestProcessingDetails: {
        wasIntercepted: type === 'browser-loaded' || type === 'mitm-response',
      },
    });
  }
  expect(count).toBe(0);
});
