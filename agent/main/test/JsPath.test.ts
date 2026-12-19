import { TestLogger } from '@stag-org/unblocked-agent-testing';
import { IJsPath } from '@stag-org/js-path';
import { JsPath } from '../lib/JsPath';
import Frame from '../lib/Frame';

class TestJsPath extends JsPath {
  public redirectNodePointer(jsPath: IJsPath): IJsPath {
    this.replaceRedirectedJsPathNodePointer(jsPath);
    return jsPath;
  }
}

function createJsPath(redirects: { [nodeId: number]: number }): TestJsPath {
  const jsPath = new TestJsPath({} as Frame, TestLogger.forTest(module));
  // a lookup limit makes a redirect walk that never ends fail the test instead of stalling it
  let lookups = 0;
  (jsPath as any).nodeIdRedirectToNewNodeId = new Proxy(redirects, {
    get(target, nodeId) {
      lookups += 1;
      if (lookups > 100) throw new Error('Too many node redirect lookups');
      return Reflect.get(target, nodeId);
    },
  });
  return jsPath;
}

test('should follow node redirects to the newest node', () => {
  const jsPath = createJsPath({ 7: 13, 13: 21 });
  expect(jsPath.redirectNodePointer([7, 'textContent'])).toEqual([21, 'textContent']);
  expect(jsPath.redirectNodePointer([13, 'textContent'])).toEqual([21, 'textContent']);
  expect(jsPath.redirectNodePointer([21, 'textContent'])).toEqual([21, 'textContent']);
  expect(jsPath.redirectNodePointer(['document', 'body'])).toEqual(['document', 'body']);
});

test('should stop following node redirects that form a cycle', () => {
  const jsPath = createJsPath({ 7: 13, 13: 7, 5: 7, 9: 9 });
  expect(jsPath.redirectNodePointer([7, 'textContent'])).toEqual([13, 'textContent']);
  expect(jsPath.redirectNodePointer([13, 'textContent'])).toEqual([7, 'textContent']);
  expect(jsPath.redirectNodePointer([5, 'textContent'])).toEqual([13, 'textContent']);
  expect(jsPath.redirectNodePointer([9, 'textContent'])).toEqual([9, 'textContent']);
});
