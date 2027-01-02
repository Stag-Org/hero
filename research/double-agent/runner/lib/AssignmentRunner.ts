import { randomUUID } from 'crypto';
import Queue from 'p-queue';
import IAssignment from '@double-agent/collect-controller/interfaces/IAssignment';
import AssignmentsClient from './AssignmentsClient';
import { IRunner, IRunnerFactory } from '../interfaces/IRunnerFactory';

export default class AssignmentRunner {
  public readonly queue: Queue;
  public beforeFinishFn?: () => Promise<void>;

  constructor(
    public runnerFactory: IRunnerFactory,
    private userAgentsToTestPath: string,
    private assignmentsDataOutDir: string,
    runnerConcurrency = 5,
    private readonly assignmentType?: IAssignment['type'],
  ) {
    this.queue = new Queue({ concurrency: runnerConcurrency });
  }

  /**
   * Runs every assignment, and rejects if anything failed (after running the rest and stopping the factory).
   */
  async run(): Promise<void> {
    const runnerID = this.runnerFactory.runnerId();

    try {
      await this.runnerFactory.startFactory();
    } catch (error) {
      console.error(`failed to start runner factory ${runnerID}`, error);
      throw error;
    }

    let stopError: Error;
    try {
      await this.runFactoryRunners(runnerID);
    } catch (error) {
      console.error(`failed to run runners for factory runner with runner Id ${runnerID}`, error);
      throw error;
    } finally {
      try {
        await this.runnerFactory.stopFactory();
      } catch (error) {
        console.error(`failed to stop runner factory with Id ${runnerID}`, error);
        stopError = error;
      }
    }
    if (stopError) throw stopError;
  }

  async runFactoryRunners(runnerID: string): Promise<void> {
    console.log(`run all assignments for runner: ${runnerID}!`);

    const assignmentsClient = new AssignmentsClient(`runner-${randomUUID()}`);
    const available = await assignmentsClient.start({
      userAgentsToTestPath: this.userAgentsToTestPath,
    });

    const assignments = available.filter(
      x => !this.assignmentType || x.type === this.assignmentType,
    );
    const errors: Error[] = [];
    for (const { id: assignmentId } of assignments) {
      void this.queue.add(async () => {
        let assignment: IAssignment;
        console.log(`Getting assignment %s of %s`, assignmentId, assignments.length);
        try {
          assignment = await assignmentsClient.activate(assignmentId);
        } catch (error) {
          console.error('ERROR activating assignment: ', error);
          errors.push(error);
          return;
        }

        console.log(
          '[%s._] RUNNING %s assignment (%s)',
          assignment.sessionId,
          assignment.type,
          assignment.id,
        );

        try {
          let runner: IRunner;
          try {
            runner = await this.runnerFactory.spawnRunner(assignment);
          } catch (error) {
            console.error(`failed to create runner ${runnerID}`, error);
            errors.push(error);
            return;
          }

          try {
            await runner.run(assignment);
          } catch (error) {
            console.error(`runner ${runnerID} run failed with exception`, error);
            errors.push(error);
          } finally {
            try {
              await runner.stop();
            } catch (error) {
              console.error(`failed to stop runner ${runnerID}`, error);
              errors.push(error);
            }
          }
        } finally {
          try {
            await assignmentsClient.release(assignment);
          } catch (error) {
            errors.push(error);
          }
        }
      });
    }

    await this.queue.onIdle();
    // collect-controller keeps the profiles in its own folder, possibly on another machine
    await assignmentsClient.downloadAll(this.assignmentsDataOutDir, true);
    if (this.beforeFinishFn) await this.beforeFinishFn();
    await assignmentsClient.finish();
    if (errors.length) {
      throw new Error(
        `${errors.length} errors running ${assignments.length} assignments. The first: ${errors[0]}`,
      );
    }
    console.log('FINISHED');
  }
}
