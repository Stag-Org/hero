import * as Fs from 'fs';
import * as Path from 'path';
import { CanceledPromiseError } from '@stag-org/commons/interfaces/IPendingWaitEvent';
import FrameEnvironment from '../lib/FrameEnvironment';

test('an evaluation failure releases the flush waiter', async () => {
  const pending = new Map();
  const owner = {
    isAttached: true,
    frame: {
      page: { framesManager: { shadowRoots: { checkHosts: async () => {} } } },
      evaluate: async () => {
        throw new Error('frame gone');
      },
    },
    flushPageEventsRecorderResolvers: pending,
  };
  await expect(FrameEnvironment.prototype.flushPageEventsRecorder.call(owner)).rejects.toThrow(
    'frame gone',
  );
  expect(pending.size).toBe(0);
});

test('an interrupted assertion batch counts every unevaluated assertion', async () => {
  const owner = {
    installedDomAssertions: new Set(['id']),
    runIsolatedFn: async () => {
      throw new CanceledPromiseError('closed');
    },
  };
  await expect(
    FrameEnvironment.prototype.runDomAssertions.call(owner, 'id', [
      [1, 'url', [], '===', 'a'],
      [1, 'url', [], '===', 'b'],
    ]),
  ).resolves.toBe(2);
});

test('two uploads can have the same basename and different contents', async () => {
  const filePathsToClean: string[] = [];
  const owner = {
    filePathsToClean,
    frame: {
      setFileInputFiles: async (_id: number, paths: string[]) => {
        expect(paths.map(p => Path.basename(p))).toEqual(['same.txt', 'same.txt']);
        expect(paths.map(p => Fs.readFileSync(p, 'utf8'))).toEqual(['first', 'last']);
      },
    },
  };
  try {
    await FrameEnvironment.prototype.setFileInputFiles.call(
      owner,
      [1],
      ['first', 'last'].map(s => ({ name: 'same.txt', data: Buffer.from(s) })),
    );
  } finally {
    for (const path of filePathsToClean) Fs.rmSync(path, { recursive: true, force: true });
  }
});
