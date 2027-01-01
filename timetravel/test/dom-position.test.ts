import { DomActionType as Action } from '@stag-org/hero-interfaces/IDomChangeEvent';
import DomNode from '../lib/DomNode';
function tree() {
  const nodes: Record<number, DomNode> = {};
  for (const n of [1, 2, 3, 4]) nodes[n] = new DomNode(nodes, n);
  nodes[3].apply({
    action: Action.added,
    parentNodeId: 1,
    nodeType: 3,
    textContent: 'first',
  } as any);
  return nodes;
}
test('an explicit empty text update clears content and an omitted field leaves it alone', () => {
  const node = tree()[3];
  node.apply({ action: Action.attribute } as any);
  expect(node.textContent).toBe('first');
  node.apply({ action: Action.text, textContent: '' } as any);
  expect(node.textContent).toBe('');
});
test('moving between parents and reordering in place keeps exactly one entry', () => {
  const nodes = tree();
  const place = (n: number, previousSiblingId?: number) =>
    nodes[n].apply({ action: Action.added, parentNodeId: 2, previousSiblingId } as any);
  place(4);
  place(3, 4);
  expect(nodes[1].children).toHaveLength(0);
  expect(nodes[2].childNodeIds).toEqual([4, 3]);
  place(3);
  expect(nodes[2].childNodeIds).toEqual([3, 4]);
  expect(nodes[3].previousSiblingId).toBeUndefined();
});
