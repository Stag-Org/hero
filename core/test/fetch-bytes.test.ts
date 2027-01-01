import { runInNewContext } from 'node:vm';
import FrameEnvironment from '../lib/FrameEnvironment';
import { heroIncludes } from '../lib/InjectedScripts';

for (const [label, body] of [
  ['buffer', Buffer.from([0, 128, 255])],
  ['subarray', Uint8Array.of(42, 0, 128, 255, 42).subarray(1, 4)],
  ['array buffer', Uint8Array.of(0, 128, 255).buffer],
  ['string', 'ok'],
] as const) {
  for (const method of ['fetch', 'createRequest'] as const) {
    test(`${method} preserves ${label} bodies`, async () => {
      let request: Request;
      const env = Object.assign(Object.create(FrameEnvironment.prototype), {
        frame: {
          navigations: { top: {} },
          waitForLoad: async () => {},
          evaluate: (expression: string) =>
            runInNewContext(`${heroIncludes}\nconst HERO=window.HERO;\n${expression}`, {
              window: {},
              atob,
              Request,
              Uint8Array,
              fetch: (url: string, init: RequestInit) => new Request(url, init),
              NodeTracker: {
                watchNode: (node: Request) => {
                  request = node;
                  return 1;
                },
              },
            }),
        },
      });
      await env[method]('https://example.test/', { body, method: 'POST' });
      expect([...new Uint8Array(await request!.arrayBuffer())]).toEqual(
        typeof body === 'string' ? [111, 107] : [0, 128, 255],
      );
    });
  }
}
