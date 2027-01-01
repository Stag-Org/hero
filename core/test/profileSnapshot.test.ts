import UserProfile from '../lib/UserProfile';
import DomStorageTracker from '@stag-org/unblocked-agent/lib/DomStorageTracker';
import { EventEmitter } from 'events';

test('a cached tab cannot overwrite live profile data', async () => {
  const cached = { localStorage: [['a', 'old']], sessionStorage: [], indexedDB: [] };
  const live = { ...cached, localStorage: [['a', 'new']] };
  const tabs = [true, false].map(active => ({
    page: {
      domStorageTracker: {
        getStorageByOrigin: async () => [
          {
            origin: 'example',
            storageForOrigin: cached,
            frame: active ? { evaluate: async () => live } : null,
          },
        ],
      },
    },
  }));
  const profile = await UserProfile.export({
    tabsById: tabs,
    options: {},
    emulationProfile: {},
    requireBrowserContext: () => ({ getCookies: async () => [] }),
  } as any);
  expect(profile.storage!.example.localStorage).toEqual(live.localStorage);
});

test('clear drains every key and final flush waits for overlapping updates', async () => {
  const localStorage = [
    ['a', '1'],
    ['', '2'],
  ];
  const session = new EventEmitter();
  const tracker = new DomStorageTracker(
    { devtoolsSession: session } as any,
    { example: { localStorage, sessionStorage: [], indexedDB: [] } },
    {} as any,
    { createChild: () => ({}) } as any,
    true,
  );
  const removed: string[] = [];
  tracker.on('dom-storage-updated', event => {
    if (event.action === 'remove') removed.push(event.key);
  });
  session.emit('DOMStorage.domStorageItemsCleared', {
    storageId: { securityOrigin: 'example', isLocalStorage: true },
  });
  expect(localStorage).toEqual([]);
  expect(removed).toEqual(['a', '']);
  const seen: string[] = [];
  (tracker as any).refreshContent = async (e: any) => {
    seen.push(e.objectStoreName);
    await Promise.resolve();
  };
  const send = (objectStoreName: string) =>
    session.emit('Storage.indexedDBContentUpdated', {
      origin: 'example',
      databaseName: 'db',
      objectStoreName,
    });
  send('a');
  await Promise.resolve();
  send('b');
  send('a');
  await tracker.finalFlush(100);
  expect(seen).toEqual(['a', 'b', 'a']);
});

test('starts IndexedDB capture while the origin is still attached', async () => {
  let reads = 0;
  const page = {
    frames: [
      {
        securityOrigin: 'example',
        isAttached: true,
        evaluate: async () => {
          reads += 1;
          return { indexedDB: [] };
        },
      },
    ],
    domStorageTracker: { storageByOrigin: { example: { indexedDB: [{ name: 'example' }] } } },
  };
  UserProfile.onIndexedDbChanged(page as any, 'example');
  page.frames[0].isAttached = false;
  expect(reads).toBe(1);
});
