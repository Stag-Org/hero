import FrameEnvironment from '../lib/FrameEnvironment';
import Tab from '../lib/Tab';

function setup() {
  const calls: string[] = [];
  const tab = Object.assign(Object.create(Tab.prototype), {
    page: { mainFrame: { id: 'main' } },
    frameEnvironmentsById: new Map(),
    frameEnvironmentsByDevtoolsId: new Map(),
    session: {
      db: {
        flush: () => calls.push('db'),
        domChanges: { getFrameChanges: (id: number, since: number) => [id, since] },
      },
    },
  });
  function add(id: number, key: string, parentId?: string, isAttached = true) {
    const env = Object.assign(Object.create(FrameEnvironment.prototype), {
      tab,
      frame: { frameId: id, id: key, parentId, isAttached },
      flushPageEventsRecorder: async () => calls.push(key),
    });
    tab.frameEnvironmentsById.set(id, env);
    tab.frameEnvironmentsByDevtoolsId.set(key, env);
    return env;
  }
  const main = add(1, 'main');
  const child = add(2, 'child', 'main');
  add(3, 'removed', 'main', false);
  add(4, 'nested', 'child');
  return { main, child, tab, calls };
}
test('only attached direct children appear in the frame list', () => {
  const { main, child } = setup();
  expect(main.childFrameEnvironments.map((x: FrameEnvironment) => x.id)).toEqual([child.id]);
});
test('the requested recorder drains before the database query', async () => {
  const { tab, calls } = setup();
  expect(await tab.getDomChanges(2, 9)).toEqual([2, 9]);
  expect(calls).toEqual(['child', 'db']);
});
test('the default query flushes the main recorder', async () => {
  const { tab, calls } = setup();
  expect(await tab.getDomChanges(undefined, 5)).toEqual([1, 5]);
  expect(calls).toEqual(['main', 'db']);
});
test('a historical frame without a live recorder is still queryable', async () => {
  const { tab, calls } = setup();
  expect(await tab.getDomChanges(10, 4)).toEqual([10, 4]);
  expect(calls).toEqual(['db']);
});
