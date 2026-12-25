import * as Path from 'path';
import { TestLogger } from '@stag-org/unblocked-agent-testing';

// Each test file logs to its own .data-test file, named for the test file, not for the Vitest worker that runs it.
test('forTest names the log file for the running test file', () => {
  const logger = TestLogger.forTest(module) as unknown as TestLogger;
  expect(Path.basename(logger.outPath)).toBe('main-test-TestLogger');
});
