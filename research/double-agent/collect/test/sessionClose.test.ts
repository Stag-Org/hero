import * as Path from 'path';
import DomEnvironmentPlugin from '../plugins/browser-dom-environment';
import HttpAssetsPlugin from '../plugins/http-assets';
import Http3UpgradePlugin from '../plugins/http3-upgrade';

const pluginsDir = Path.resolve(__dirname, '../plugins');

test("ends a closed session's DOM waits", async () => {
  const plugin = new DomEnvironmentPlugin(`${pluginsDir}/browser-dom-environment`);
  const wait = (sessionId: string): Promise<void> =>
    (plugin as any).waitUntilFinished({
      url: new URL(`https://example.test/wait-until-finished?pageName=BrowserDom`),
      res: { end() {} },
      session: { id: sessionId },
    });
  const closedWait = wait('1');
  const openWait = wait('10');

  await plugin.closeServersForSession('1');
  await expect(withTimeout(closedWait)).rejects.toThrow('The session closed before the page saved');
  expect(Object.keys((plugin as any).pendingByKey)).toEqual(['10:https::BrowserDom']);

  (plugin as any).pendingByKey['10:https::BrowserDom'].resolve();
  await openWait;
});

test("drops a closed session's request counts and page times", async () => {
  const assets = new HttpAssetsPlugin(`${pluginsDir}/http-assets`);
  const counts: Map<string, number> = (assets as any).requestCountBySessionPath;
  counts.set('1:https:/page', 1);
  counts.set('10:https:/page', 1);
  await assets.closeServersForSession('1');
  expect([...counts.keys()]).toEqual(['10:https:/page']);

  const http3 = new Http3UpgradePlugin(`${pluginsDir}/http3-upgrade`);
  const pageTimes: Map<string, number> = (http3 as any).pageTimeBySessionId;
  pageTimes.set('1', 1);
  pageTimes.set('10', 1);
  await http3.closeServersForSession('1');
  expect([...pageTimes.keys()]).toEqual(['10']);
});

function withTimeout<T>(promise: Promise<T>): Promise<T> {
  let timeout: NodeJS.Timeout;
  return Promise.race([
    promise,
    new Promise<T>((_resolve, reject) => {
      timeout = setTimeout(() => reject(new Error('Still waiting')), 2e3);
    }),
  ]).finally(() => clearTimeout(timeout));
}
