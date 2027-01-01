import { DomActionType } from '@stag-org/hero-interfaces/IDomChangeEvent';
import FrameEnvironment from '../lib/FrameEnvironment';

test('a fragment-bearing document, its doctype and the next upload share a navigation', () => {
  const history = [
    { id: 4, finalUrl: 'https://example.test/previous' },
    { id: 3, finalUrl: 'https://example.test/page?q=1' },
    { id: 2, finalUrl: 'https://example.test/page' },
  ];
  const saved: number[] = [];
  const doctypes: number[] = [];
  const env: any = {
    tab: { id: 1, emit: () => {} },
    id: 2,
    logger: { stats: () => {} },
    emit: () => {},
    lastDomChangeDocumentNavigationId: 2,
    navigations: {
      get: (id: number) => history.find(x => x.id === id),
      findMostRecentHistory: (predicate: any) => history.find(predicate),
    },
    session: {
      commands: { last: { id: 9 }, getCommandForTimestamp: () => ({ id: 9 }) },
      db: {
        domChanges: { insert: (_tab: number, _frame: number, id: number) => saved.push(id) },
        frameNavigations: { insert: (nav: any) => doctypes.push(nav.id) },
      },
    },
  };
  function upload(changes: any[]) {
    FrameEnvironment.prototype.onPageRecorderEvents.call(env, [changes, [], [], [], []] as any);
  }
  upload([
    [DomActionType.newDocument, { textContent: 'https://example.test/page?q=1#intro' }, 1],
    [DomActionType.added, { nodeType: 10, textContent: 'html' }, 2],
  ]);
  upload([[DomActionType.added, { nodeType: 1 }, 3]]);
  expect(saved).toEqual([3, 3, 3]);
  expect(doctypes).toEqual([3]);
  upload([[DomActionType.location, { textContent: 'https://example.test/page?q=1#other' }, 4]]);
  expect(saved[3]).toBeUndefined();
});
