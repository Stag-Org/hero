import { DomActionType as Action } from '@stag-org/hero-interfaces/IDomChangeEvent';
import DomNode, { NodeType } from '../lib/DomNode';
import Assertions from '../lib/DomStateAssertions';
import Generator from '../lib/DomStateGenerator';
import XPath from '../lib/XPathGenerator';
const xpath = new XPath({} as any);
function node(attrs: object) {
  const n = new DomNode({}, 1);
  n.apply({ nodeType: 1, tagName: 'BUTTON', action: Action.added, ...attrs } as any);
  return n;
}
test('mixed quotes use XPath literals for ids, attributes and text', () => {
  const value = `it's "ok"`;
  const n = node({ attributes: { id: value } });
  for (const expr of [
    xpath.attributeSelector('/BUTTON', n),
    xpath.getIdPath(n),
    xpath.countTagsWithText('BUTTON', value),
  ])
    expect(expr).toContain('concat(');
});
test('absence differs from an attribute containing the string null', () => {
  const n = node({ attributes: { disabled: null, title: 'null' } });
  expect(xpath.attributeSelector('/BUTTON', n)).toBe('/BUTTON[not(@disabled)][@title="null"]');
});
test('SVG steps match the recorded namespace and local name', () => {
  const n = node({
    tagName: 'svg',
    namespaceUri: 'http://www.w3.org/2000/svg',
    attributes: { id: 'icon' },
  });
  for (const expr of [xpath.getIdPath(n), xpath.getTagPath(n)]) {
    expect(expr).toContain('namespace-uri()="http://www.w3.org/2000/svg"');
    expect(expr).toContain('local-name()="svg"');
  }
});
test('document XPath cannot select shadow descendants', () => {
  const nodes: Record<number, DomNode> = {};
  for (const i of [1, 2, 3]) nodes[i] = new DomNode(nodes, i);
  nodes[1].apply({ action: Action.added, nodeType: NodeType.ShadowRoot } as any);
  for (const i of [2, 3])
    nodes[i].apply({
      action: Action.added,
      nodeType: 1,
      parentNodeId: i - 1,
      tagName: 'DIV',
    } as any);
  const sessionAssertions = new Assertions();
  const g = Object.assign(Object.create(Generator.prototype), { sessionAssertions });
  g.processDomChanges(
    { getNode: () => nodes[3], getXpathGenerator: () => xpath },
    { sessionId: 's', mainFrameIds: new Set([1]) },
    [{ action: Action.added, frameId: 1, nodeId: 3 }],
  );
  expect(sessionAssertions.iterateSessionAssertionsByFrameId('s')).toEqual([]);
});
