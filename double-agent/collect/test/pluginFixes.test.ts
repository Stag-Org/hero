import * as Fs from 'fs';
import * as Path from 'path';
import * as vm from 'vm';
import BrowserSpeechPlugin from '@double-agent/collect-browser-speech';
import HttpHeadersPlugin from '@double-agent/collect-http-basic-headers';
import { isConnectionForSession } from '@double-agent/collect-http2-session';
import { axiosPath } from '@double-agent/collect-http-xhr';
import { AssignmentType } from '@double-agent/collect-controller/interfaces/IAssignment';

test('a session finds only the HTTP/2 connections it used, not those of sessions whose ids start the same (#227)', () => {
  const connection = (sessionId: string): any => ({
    sessionIds: new Set(),
    activity: [{ type: 'stream', data: { path: `/?sessionId=${sessionId}&x=1` } }],
  });
  expect(isConnectionForSession(connection('1'), '1')).toBe(true);
  expect(isConnectionForSession(connection('10'), '1')).toBe(false);
  expect(isConnectionForSession(connection('19'), '1')).toBe(false);
  expect(isConnectionForSession({ sessionIds: new Set(['7']), activity: [] } as any, '7')).toBe(
    true,
  );
});

test('the speech plugin visits its http page as well as its https page (#229)', () => {
  const plugin = new BrowserSpeechPlugin(
    Path.dirname(require.resolve('@double-agent/collect-browser-speech/package.json')),
  );
  const pages = plugin.pagesByAssignmentType[AssignmentType.Individual];
  expect(pages.map(x => x.route.protocol).sort()).toEqual(['http', 'https']);
});

test('the axios served to a script tag runs without CommonJS (#230)', () => {
  const sandbox: any = {};
  sandbox.globalThis = sandbox;
  vm.runInNewContext(Fs.readFileSync(axiosPath, 'utf8'), sandbox);
  expect(typeof sandbox.axios?.get).toBe('function');
});

test('the http-basic-headers page that navigates by script is flagged', () => {
  const plugin = new HttpHeadersPlugin(
    Path.dirname(require.resolve('@double-agent/collect-http-basic-headers/package.json')),
  );
  const pages = plugin.pagesByAssignmentType[AssignmentType.Individual];
  const flagged = pages.filter(x => x.navigatesItself).map(x => x.route.path);
  expect(flagged).toEqual(['/useJsToLoadNextPage', '/useJsToLoadNextPage', '/useJsToLoadNextPage']);
  // the plugin's servers start with a session; the page only needs a port
  jest.spyOn(plugin as any, 'getServer').mockReturnValue({ port: 1 });
  const sessionPage = plugin.convertToSessionPage(
    pages.find(x => x.navigatesItself),
    'session-1',
    3,
  );
  expect(sessionPage.navigatesItself).toBe(true);
});
