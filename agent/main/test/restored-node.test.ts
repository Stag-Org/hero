import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

function tracker() {
  const scope = { window: {} as Window, exports: {}, crypto: globalThis.crypto };
  runInNewContext(readFileSync(require.resolve('../injected-scripts/NodeTracker'), 'utf8'), scope);
  return scope.window.NodeTracker;
}
test.each([1, 10])('a restore %s ahead of the last assigned id reserves the restored slot', gap => {
  const nodes = tracker();
  const first = {} as Node;
  const restored = {} as Node;
  const next = {} as Node;
  const prior = nodes.watchNode(first)!;
  nodes.restore(prior + gap, restored);
  const allocated = nodes.watchNode(next);
  expect(allocated).toBe(prior + gap + 1);
  expect(nodes.getWatchedNodeWithId(prior + gap)).toBe(restored);
  expect(nodes.getWatchedNodeWithId(prior)).toBe(first);
  expect(nodes.getWatchedNodeWithId(allocated!)).toBe(next);
});
