import { AssignmentType } from '@double-agent/collect-controller/interfaces/IAssignment';
import IRequestDetails from '../interfaces/IRequestDetails';
import SessionTracker from '../lib/SessionTracker';

let tracker: SessionTracker;

beforeAll(() => {
  tracker = new SessionTracker();
  // sessions without plugins: no servers to start
  (tracker as any).pluginDelegate = { plugins: [] };
});

afterAll(() => tracker.shutdown());

test("records each request's details without its body", async () => {
  const session = await tracker.createSession(AssignmentType.Individual, 'mac-os-14--chrome-120-0');
  const details = {
    url: '/save',
    userAgentString: 'Mozilla/5.0',
    bodyJson: { dom: 'x'.repeat(1e6) },
  };
  session.recordRequest(details as IRequestDetails);
  expect(session.requests).toEqual([{ url: '/save', userAgentString: 'Mozilla/5.0' }]);
  // the plugin still reads it
  expect(details.bodyJson.dom).toHaveLength(1e6);
});

test('records at most 5,000 requests for a session', async () => {
  const session = await tracker.createSession(AssignmentType.Individual, 'mac-os-14--chrome-120-0');
  for (let i = 0; i < 6000; i += 1) {
    session.recordRequest({ url: `/page${i}`, userAgentString: 'Mozilla/5.0' } as IRequestDetails);
  }
  expect(session.requests).toHaveLength(5000);
  expect(session.requests[4999].url).toBe('/page4999');
});
