import domWaitUntilFinishedUrl from '../lib/domWaitUntilFinishedUrl';

test('waits on the window page by its own name', () => {
  expect(
    domWaitUntilFinishedUrl(
      'https://collect.test:3004/browser-dom-environment/?sessionId=2&pageIndex=1',
    ),
  ).toBe(
    'https://collect.test:3004/browser-dom-environment/wait-until-finished?sessionId=2&pageIndex=1&pageName=BrowserDom',
  );
});

test('waits on a worker or iframe page by the name its dump saves under (#271)', () => {
  expect(
    domWaitUntilFinishedUrl(
      'https://collect.test:3004/browser-dom-environment/load-dedicated-worker?pageIndex=2&sessionId=3',
    ),
  ).toBe(
    'https://collect.test:3004/browser-dom-environment/wait-until-finished?pageIndex=2&sessionId=3&pageName=DedicatedWorkerDom',
  );
  expect(
    domWaitUntilFinishedUrl(
      'http://collect.test:3000/browser-dom-environment/load-iframe-sandbox?sessionId=3',
    ),
  ).toBe(
    'http://collect.test:3000/browser-dom-environment/wait-until-finished?sessionId=3&pageName=IFrameSandboxDom',
  );
});

test('refuses a page it has no name for', () => {
  expect(() =>
    domWaitUntilFinishedUrl('https://collect.test/browser-dom-environment/load-new-thing'),
  ).toThrow('Unknown browser-dom-environment page');
});
