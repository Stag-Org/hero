import IAssignment from '@double-agent/collect-controller/interfaces/IAssignment';
import AssignmentRunner from '../lib/AssignmentRunner';
import AssignmentsClient from '../lib/AssignmentsClient';
import { IRunner, IRunnerFactory } from '../interfaces/IRunnerFactory';

let ran: string[];

function factory(overrides: Partial<IRunnerFactory> = {}, runFails?: string): IRunnerFactory {
  return {
    runnerId: () => 'test',
    startFactory: jest.fn(async () => null),
    stopFactory: jest.fn(async () => null),
    spawnRunner: jest.fn(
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
  jest.spyOn(console, 'error').mockImplementation(() => null);
  jest.spyOn(console, 'log').mockImplementation(() => null);
  jest
    .spyOn(AssignmentsClient.prototype, 'start')
    .mockResolvedValue([{ id: '1' }, { id: '2' }, { id: '3' }] as IAssignment[]);
  jest
    .spyOn(AssignmentsClient.prototype, 'activate')
    .mockImplementation(async id => ({ id, sessionId: `session-${id}` }) as IAssignment);
  jest.spyOn(AssignmentsClient.prototype, 'finish').mockResolvedValue(undefined);
  // the runner downloads each finished assignment's profiles from the controller
  jest.spyOn(AssignmentsClient.prototype, 'downloadAll').mockResolvedValue(undefined);
});

afterEach(() => {
  jest.restoreAllMocks();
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
    spawnRunner: jest.fn(async () => {
      throw new Error('no browser');
    }),
  });
  await expect(run(runnerFactory)).rejects.toThrow('no browser');
});

test('rejects when the factory cannot start or stop', async () => {
  const cannotStart = factory({
    startFactory: jest.fn(async () => {
      throw new Error('cannot start');
    }),
  });
  await expect(run(cannotStart)).rejects.toThrow('cannot start');
  expect(cannotStart.spawnRunner).not.toHaveBeenCalled();

  const cannotStop = factory({
    stopFactory: jest.fn(async () => {
      throw new Error('cannot stop');
    }),
  });
  await expect(run(cannotStop)).rejects.toThrow('cannot stop');
});

test('rejects, rather than exiting the process, when an assignment cannot be activated', async () => {
  const exit = jest.spyOn(process, 'exit').mockImplementation((() => null) as () => never);
  jest
    .spyOn(AssignmentsClient.prototype, 'activate')
    .mockRejectedValue(new Error('controller is gone'));
  const runnerFactory = factory();

  await expect(run(runnerFactory)).rejects.toThrow('controller is gone');
  expect(exit).not.toHaveBeenCalled();
  // the rest are skipped
  expect(AssignmentsClient.prototype.activate).toHaveBeenCalledTimes(1);
  expect(runnerFactory.stopFactory).toHaveBeenCalled();
});
