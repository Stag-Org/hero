"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const FlowCommand_1 = __importDefault(require("./FlowCommand"));
class FlowCommands {
    get runningFlowCommand() {
        for (let i = this.flowCommands.length - 1; i >= 0; i--)
            if (this.flowCommands[i].isRunning)
                return this.flowCommands[i];
        return undefined;
    }
    get isRunning() {
        return this.flowCommands.some(x => x.isRunning);
    }
    constructor(coreTab) {
        this.coreTab = coreTab;
        this.flowCommands = [];
    }
    async create(commandFn, exitState, callsitePath, options) {
        const id = this.flowCommands.length + 1;
        const parentFlow = this.runningFlowCommand;
        let flowCommand;
        if (parentFlow) {
            const key = JSON.stringify(callsitePath);
            const slot = parentFlow.nextChildSlot(key);
            if (parentFlow.retryNumber > 0) {
                flowCommand = this.flowCommands.filter(x => x.parentId === parentFlow.id && JSON.stringify(x.callsitePath) === key)[slot];
                if (flowCommand) {
                    flowCommand.prepareRetry(commandFn, exitState, options);
                    return flowCommand;
                }
            }
        }
        flowCommand = new FlowCommand_1.default(this.coreTab, commandFn, exitState, id, parentFlow, callsitePath, options);
        this.flowCommands.push(flowCommand);
        await this.coreTab.commandQueue.runOutOfBand('Tab.registerFlowCommand', flowCommand.id, flowCommand.parentId, callsitePath);
        return flowCommand;
    }
    didRunFlowHandlers() {
        for (const flowCommand of this.flowCommands) {
            if (flowCommand.isRunning)
                flowCommand.isFlowStateChanged = true;
        }
    }
}
exports.default = FlowCommands;
//# sourceMappingURL=FlowCommands.js.map