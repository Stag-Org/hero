import { promises as Fs } from 'fs';
import * as Path from 'path';
import { tmpdir } from 'os';
import SeleniumRunner from '@stag-org/double-agent-stacks/lib/SeleniumRunner';
import AssignmentsClient from '@double-agent/runner/lib/AssignmentsClient';
import SeleniumRunners from '../lib/SeleniumRunners';

let folder: string;
beforeEach(async () => {
  folder = await Fs.mkdtemp(Path.join(tmpdir(), 'runner-'));
  vi.spyOn(AssignmentsClient.prototype, 'createSingleUserAgentIdAssignment').mockResolvedValue({
    id: 'a',
  } as any);
  vi.spyOn(AssignmentsClient.prototype, 'finish').mockResolvedValue(undefined);
  vi.spyOn(SeleniumRunner.prototype, 'run').mockResolvedValue(undefined);
});

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await Fs.rm(folder, { force: true, recursive: true });
});

function run(quit = async () => {}) {
  return new SeleniumRunners().runAssignment(
    async () => ({ quit }) as any,
    'Chrome',
    '120',
    'fixture',
    {
      downloadDir: folder,
      rerunPluginIds: ['sample'],
    },
  );
}

test('old files cannot satisfy an empty download', async () => {
  await Fs.writeFile(Path.join(folder, 'sample.json'), 'old');
  vi.spyOn(AssignmentsClient.prototype, 'downloadAssignmentProfiles').mockResolvedValue(undefined);
  expect(await run()).toBe(false);
  expect(await Fs.readFile(Path.join(folder, 'sample.json'), 'utf8')).toBe('old');
});

test('only requested, fresh results count for completion', async () => {
  vi.spyOn(AssignmentsClient.prototype, 'downloadAssignmentProfiles').mockImplementation(
    async (_, dir) => {
      await Fs.writeFile(Path.join(dir, 'sample--1.json'), '{}');
    },
  );
  expect(await run()).toBe(true);
  expect(await Fs.readdir(folder)).toEqual(['sample--1.json']);
  expect(AssignmentsClient.prototype.finish).not.toHaveBeenCalled();
});

test('failure releases the controller even if quit stalls', async () => {
  vi.useFakeTimers();
  vi.mocked(SeleniumRunner.prototype.run).mockRejectedValue(new Error('failed'));
  const result = run(() => new Promise<void>(() => {}));
  await vi.advanceTimersByTimeAsync(10001);
  expect(await result).toBe(false);
  expect(AssignmentsClient.prototype.finish).toHaveBeenCalledOnce();
});
