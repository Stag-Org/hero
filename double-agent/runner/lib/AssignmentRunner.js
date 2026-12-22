"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const p_queue_1 = require("p-queue");
const AssignmentsClient_1 = require("./AssignmentsClient");
class AssignmentRunner {
    constructor(runnerFactory, userAgentsToTestPath, assignmentsDataOutDir, runnerConcurrency = 5) {
        this.runnerFactory = runnerFactory;
        this.userAgentsToTestPath = userAgentsToTestPath;
        this.assignmentsDataOutDir = assignmentsDataOutDir;
        this.queue = new p_queue_1.default({ concurrency: runnerConcurrency });
    }
    /**
     * Runs every assignment, and rejects if anything failed (after running the rest and stopping the factory).
     */
    async run() {
        const runnerID = this.runnerFactory.runnerId();
        try {
            await this.runnerFactory.startFactory();
        }
        catch (error) {
            console.error(`failed to start runner factory ${runnerID}`, error);
            throw error;
        }
        let stopError;
        try {
            await this.runFactoryRunners(runnerID);
        }
        catch (error) {
            console.error(`failed to run runners for factory runner with runner Id ${runnerID}`, error);
            throw error;
        }
        finally {
            try {
                await this.runnerFactory.stopFactory();
            }
            catch (error) {
                console.error(`failed to stop runner factory with Id ${runnerID}`, error);
                stopError = error;
            }
        }
        if (stopError)
            throw stopError;
    }
    async runFactoryRunners(runnerID) {
        console.log(`run all assignments for runner: ${runnerID}!`);
        const assignmentsClient = new AssignmentsClient_1.default(`runner-${runnerID}`);
        const assignments = await assignmentsClient.start({
            userAgentsToTestPath: this.userAgentsToTestPath,
        });
        const errors = [];
        for (const { id: assignmentId } of assignments) {
            void this.queue.add(async () => {
                let assignment;
                console.log(`Getting assignment %s of %s`, assignmentId, assignments.length);
                try {
                    assignment = await assignmentsClient.activate(assignmentId);
                }
                catch (error) {
                    console.error('ERROR activating assignment: ', error);
                    errors.push(error);
                    // the controller can't hand out assignments: skip the rest
                    this.queue.clear();
                    return;
                }
                console.log('[%s._] RUNNING %s assignment (%s)', assignment.sessionId, assignment.type, assignment.id);
                let runner;
                try {
                    runner = await this.runnerFactory.spawnRunner(assignment);
                }
                catch (error) {
                    console.error(`failed to create runner ${runnerID}`, error);
                    errors.push(error);
                    return;
                }
                try {
                    await runner.run(assignment);
                }
                catch (error) {
                    console.error(`runner ${runnerID} run failed with exception`, error);
                    errors.push(error);
                }
                finally {
                    try {
                        await runner.stop();
                    }
                    catch (error) {
                        console.error(`failed to stop runner ${runnerID}`, error);
                        errors.push(error);
                    }
                }
            });
        }
        await this.queue.onIdle();
        // collect-controller keeps the profiles in its own folder, possibly on another machine
        await assignmentsClient.downloadAll(this.assignmentsDataOutDir);
        if (this.beforeFinishFn)
            await this.beforeFinishFn();
        await assignmentsClient.finish();
        if (errors.length) {
            throw new Error(`${errors.length} errors running ${assignments.length} assignments. The first: ${errors[0]}`);
        }
        console.log('FINISHED');
    }
}
exports.default = AssignmentRunner;
//# sourceMappingURL=AssignmentRunner.js.map