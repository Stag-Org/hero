import * as Path from 'path';
import DomEnvironmentPlugin from '../plugins/browser-dom-environment';

let plugin: DomEnvironmentPlugin;

beforeEach(() => {
  plugin = new DomEnvironmentPlugin(Path.resolve(__dirname, '../plugins/browser-dom-environment'));
});

test('waits only on the pages that save a dump', async () => {
  const response = fakeResponse();
  await withTimeout((plugin as any).waitUntilFinished(waitContext('Other', response)));
  expect(response.status).toBe(400);
  expect(Object.keys((plugin as any).pendingByKey)).toEqual([]);
});

test('a second wait for a page ends with the first', async () => {
  const first = fakeResponse();
  const second = fakeResponse();
  const waits = [
    (plugin as any).waitUntilFinished(waitContext('BrowserDom', first)),
    (plugin as any).waitUntilFinished(waitContext('BrowserDom', second)),
  ];
  (plugin as any).pendingByKey['s1:https::BrowserDom'].resolve();
  await withTimeout(Promise.all(waits));
  expect([first.isEnded, second.isEnded]).toEqual([true, true]);
});

function waitContext(pageName: string, res: any): any {
  const url = new URL(
    `https://example.test/browser-dom-environment/wait-until-finished?sessionId=s1&pageName=${pageName}`,
  );
  return { url, res, session: { id: 's1' } };
}

function fakeResponse(): { status?: number; isEnded: boolean } & Record<string, any> {
  const res = {
    status: undefined as number,
    isEnded: false,
    writeHead(status: number) {
      res.status = status;
      return res;
    },
    end() {
      res.isEnded = true;
      return res;
    },
  };
  return res;
}

function withTimeout<T>(promise: Promise<T>): Promise<T> {
  let timeout: NodeJS.Timeout;
  return Promise.race([
    promise,
    new Promise<T>((_resolve, reject) => {
      timeout = setTimeout(() => reject(new Error('Still waiting')), 2e3);
    }),
  ]).finally(() => clearTimeout(timeout));
}
