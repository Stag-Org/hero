import * as hero from '../helpers';
import * as agent from '../../agent/testing/helpers';

// The file cleanup hook in vitest.setupPerTest.js compares these resource counts.
function listeners() {
  const runtime = process as NodeJS.Process & { getActiveResourcesInfo(): string[] };
  return runtime.getActiveResourcesInfo().filter(kind => kind === 'TCPServerWrap').length;
}
describe.each([
  ['Hero', hero],
  ['Agent', agent],
] as const)('%s fixtures', (_name, fixtures) => {
  test('an open Koa server remains visible until closed', async () => {
    const before = listeners();
    const server = await fixtures.runKoaServer(false);
    try {
      expect(listeners()).toBe(before + 1);
    } finally {
      await fixtures.afterEach();
    }
    expect(server.server.listening).toBe(false);
  });
  test('an open HTTP server remains visible until closed', async () => {
    const before = listeners();
    const fixture = await fixtures.runHttpServer();
    try {
      expect(listeners()).toBe(before + 1);
    } finally {
      await fixtures.afterEach();
    }
    expect(fixture.server.listening).toBe(false);
  });
});
