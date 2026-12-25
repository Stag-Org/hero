import ISourceCodeLocation from '@stag-org/commons/interfaces/ISourceCodeLocation';
import IDomState from '@stag-org/hero-interfaces/IDomState';
import IFlowCommandOptions from '@stag-org/hero-interfaces/IFlowCommandOptions';
import CoreTab from './CoreTab';
import FlowCommand from './FlowCommand';
export default class FlowCommands {
    private readonly coreTab;
    private readonly flowCommands;
    get runningFlowCommand(): FlowCommand | undefined;
    get isRunning(): boolean;
    constructor(coreTab: CoreTab);
    create<T>(commandFn: () => Promise<T>, exitState: IDomState | undefined, callsitePath: ISourceCodeLocation[], options?: IFlowCommandOptions): Promise<FlowCommand<T>>;
    didRunFlowHandlers(): void;
}
