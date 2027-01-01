import { createSession } from '@stag-org/hero-testing/helpers';
import { Helpers } from '@stag-org/hero-testing';
import DomNode from '../lib/DomNode';
import XPath from '../lib/XPathGenerator';
afterAll(Helpers.afterAll);
afterEach(Helpers.afterEach);
test('generated expressions select real SVG and quoted text in Chrome', async () => {
  const { tab } = await createSession();
  const server = await Helpers.runKoaServer(true);
  server.get('/shape', ctx => {
    ctx.body = '<body><button></button><svg></svg></body>';
  });
  await tab.goto(server.baseUrl + '/shape');
  await tab.waitForLoad('DomContentLoaded');
  const text = `it's "ok"`;
  const x = new XPath({} as any);
  const svg = new DomNode({}, 1);
  svg.apply({
    tagName: 'svg',
    namespaceUri: 'http://www.w3.org/2000/svg',
    attributes: { id: text, hidden: null },
  } as any);
  await tab.getJsValue(
    `(() => {
 document.body.innerHTML = '<button></button><svg></svg>';
 document.querySelector('button').textContent = ${JSON.stringify(text)};
 document.querySelector('svg').id = ${JSON.stringify(text)};
 return true;
 })()`,
    { world: 'main' },
  );
  const expression = XPath.createEvaluateExpression([
    x.countTagsWithText('BUTTON', text),
    x.count(x.getIdPath(svg)),
    x.count(x.attributeSelector('/HTML/BODY' + x.getTagPath(svg), svg)),
  ]);
  expect(await tab.getJsValue(expression, { world: 'main' })).toEqual([1, 1, 1]);
});
