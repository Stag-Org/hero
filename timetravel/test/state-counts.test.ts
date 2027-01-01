import { DomActionType as Action } from '@stag-org/hero-interfaces/IDomChangeEvent';
import Assertions from '../lib/DomStateAssertions';
import Generator from '../lib/DomStateGenerator';
test('remove a shared assertion from three states and preserve a differing result', () => {
  const states: any[] = [1, 1, 2, 1].map(result => ({ 1: { path: { result } } }));
  Assertions.removeAssertsSharedBetweenStates(states);
  expect(states.map(s => s[1].path?.result)).toEqual([undefined, undefined, 2, undefined]);
});
test('a missing frame between three matching states does not end the comparison', () => {
  const states: any[] = [1, 0, 1, 0, 1, 0].map(id => (id ? { 1: { path: { result: 2 } } } : {}));
  Assertions.removeAssertsSharedBetweenStates(states);
  expect(states.every(s => !s[1]?.path)).toBe(true);
});
test('additions and removals accumulate under the recorded xpath key', () => {
  const sessionAssertions = new Assertions();
  const g = Object.assign(Object.create(Generator.prototype), { sessionAssertions });
  const dom = {
    getNode: () => ({ nodeType: 1 }),
    getXpathGenerator: () => ({
      getTagPath: () => '/DIV',
      count: (p: string) => 'count(' + p + ')',
    }),
  };
  const change = (action: Action) => {
    g.processDomChanges(dom, { sessionId: 's', mainFrameIds: new Set([1]) }, [
      { action, frameId: 1, nodeId: 2 },
    ]);
    return sessionAssertions.getSessionAssertionWithQuery(
      's',
      1,
      Assertions.generateKey('xpath', ['count(/DIV)']),
    )?.result;
  };
  expect([change(Action.added), change(Action.added), change(Action.removed)]).toEqual([1, 2, 1]);
});
