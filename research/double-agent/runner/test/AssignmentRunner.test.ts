import IAssignment from '@double-agent/collect-controller/interfaces/IAssignment';
import AssignmentRunner from '../lib/AssignmentRunner';
import AssignmentsClient from '../lib/AssignmentsClient';
import { IRunner, IRunnerFactory } from '../interfaces/IRunnerFactory';

let ran: string[];

function factory(overrides: Partial<IRunnerFactory> = {}, runFails?: string): IRunnerFactory {
  return {
    runnerId: () => 'test',
    startFactory: vi.fn(async () => null),
    stopFactory: vi.fn(async () => null),
    spawnRunner: vi.fn(
      async (): Promise<IRunner> => ({
        async run(assignment: IAssignment) {
          ran.push(assignment.id);
          if (assignment.id === runFails) throw new Error(`assignment ${runFails} failed`);
        },
        stop: async () => null,
      }),
    ),
    ...overrides,
  };
}

function run(runnerFactory: IRunnerFactory): Promise<void> {
  return new AssignmentRunner(runnerFactory, 'userAgentsToTest.json', 'assignments', 1).run();
}

beforeEach(() => {
  ran = [];
  vi.spyOn(console, 'error').mockImplementation(() => null);
  vi.spyOn(console, 'log').mockImplementation(() => null);
  vi.spyOn(AssignmentsClient.prototype, 'start').mockResolvedValue([
    { id: '1' },
    { id: '2' },
    { id: '3' },
  ] as IAssignment[]);
  vi.spyOn(AssignmentsClient.prototype, 'activate').mockImplementation(
    async id => ({ id, sessionId: `session-${id}` }) as IAssignment,
  );
  vi.spyOn(AssignmentsClient.prototype, 'release').mockResolvedValue(undefined);
  vi.spyOn(AssignmentsClient.prototype, 'finish').mockResolvedValue(undefined);
  // the runner downloads each finished assignment's profiles from the controller
  vi.spyOn(AssignmentsClient.prototype, 'downloadAll').mockResolvedValue(undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

test('resolves when every assignment runs', async () => {
  const runnerFactory = factory();
  await expect(run(runnerFactory)).resolves.toBeUndefined();
  expect(ran).toEqual(['1', '2', '3']);
  expect(runnerFactory.stopFactory).toHaveBeenCalled();
});

test('rejects when a runner fails, after running the other assignments', async () => {
  const runnerFactory = factory({}, '2');
  await expect(run(runnerFactory)).rejects.toThrow('assignment 2 failed');
  expect(ran).toEqual(['1', '2', '3']);
  expect(AssignmentsClient.prototype.finish).toHaveBeenCalled();
  expect(runnerFactory.stopFactory).toHaveBeenCalled();
});

test('rejects when a runner cannot be created', async () => {
  const runnerFactory = factory({
    spawnRunner: vi.fn(async () => {
      throw new Error('no browser');
    }),
  });
  await expect(run(runnerFactory)).rejects.toThrow('no browser');
  expect(AssignmentsClient.prototype.release).toHaveBeenCalledTimes(3);
});

test('rejects when the factory cannot start or stop', async () => {
  const cannotStart = factory({
    startFactory: vi.fn(async () => {
      throw new Error('cannot start');
    }),
  });
  await expect(run(cannotStart)).rejects.toThrow('cannot start');
  expect(cannotStart.spawnRunner).not.toHaveBeenCalled();

  const cannotStop = factory({
    stopFactory: vi.fn(async () => {
      throw new Error('cannot stop');
    }),
  });
  await expect(run(cannotStop)).rejects.toThrow('cannot stop');
});

test('rejects, rather than exiting the process, when an assignment cannot be activated', async () => {
  const exit = vi.spyOn(process, 'exit').mockImplementation((() => null) as () => never);
  vi.spyOn(AssignmentsClient.prototype, 'activate').mockRejectedValue(
    new Error('controller is gone'),
  );
  const runnerFactory = factory();

  await expect(run(runnerFactory)).rejects.toThrow('controller is gone');
  expect(exit).not.toHaveBeenCalled();
  expect(AssignmentsClient.prototype.activate).toHaveBeenCalledTimes(3);
  expect(runnerFactory.stopFactory).toHaveBeenCalled();
});

test('a limited workload activates only the requested assignment type', async () => {
  vi.mocked(AssignmentsClient.prototype.start).mockResolvedValue([
    { id: 'first', type: 'Individual' },
    { id: 'second', type: 'OverTime' },
  ] as IAssignment[]);
  await new AssignmentRunner(factory(), 'input.json', 'assignments', 1, 'OverTime').run();
  expect(ran).toEqual(['second']);
});

test('independent batches own distinct controller namespaces', async () => {
  await Promise.all([run(factory()), run(factory())]);
  const users = vi
    .mocked(AssignmentsClient.prototype.start)
    .mock.contexts.map(client => (client as AssignmentsClient).userId);
  expect(new Set(users).size).toBe(2);
});

test('a failed activation leaves other assignments queued', async () => {
  vi.mocked(AssignmentsClient.prototype.activate).mockRejectedValueOnce(new Error('busy'));
  await expect(run(factory())).rejects.toThrow('busy');
  expect(ran).toEqual(['2', '3']);
  expect(AssignmentsClient.prototype.release).toHaveBeenCalledTimes(2);
});
