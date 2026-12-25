import { AssignmentType } from '@double-agent/collect-controller/interfaces/IAssignment';
import Session from '../lib/Session';
import SessionTracker from '../lib/SessionTracker';

test('gives each session a random id', async () => {
  const tracker = new SessionTracker();
  // sessions without plugins: no servers to start
  (tracker as any).pluginDelegate = { plugins: [] };
  try {
    const ids: string[] = [];
    for (let i = 0; i < 20; i += 1) {
      ids.push(
        (await tracker.createSession(AssignmentType.Individual, 'mac-os-14--chrome-120-0')).id,
      );
    }
    for (const id of ids) expect(id).toMatch(/^[0-9a-f]{32}$/);
    expect(new Set(ids).size).toBe(ids.length);
    expect(tracker.getSession(ids[0]).id).toBe(ids[0]);
  } finally {
    await tracker.shutdown();
  }
});

test('records a request that has no User-Agent header', () => {
  const session = new Session('test', undefined, AssignmentType.Individual, null, null);
  const request = { time: new Date(), url: 'https://example.org/', resourceType: 'Document' };

  expect(() =>
    session.recordRequest({ ...request, userAgentString: undefined } as any),
  ).not.toThrow();
  expect(session.requests).toHaveLength(1);
  expect(session.userAgentString).toBeUndefined();

  session.recordRequest({
    ...request,
    userAgentString: 'Mozilla/5.0 (Windows NT 10.0) Chrome/120.0.0.0',
  } as any);
  expect(session.userAgentId).toBe('windows-10--chrome-120-0');
});
