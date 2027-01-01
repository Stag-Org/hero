import ISourceCodeLocation from '@stag-org/commons/interfaces/ISourceCodeLocation';
import IDomState from '@stag-org/hero-interfaces/IDomState';
import IFlowCommandOptions from '@stag-org/hero-interfaces/IFlowCommandOptions';
import CoreTab from './CoreTab';
import IFlowCommand from '../interfaces/IFlowCommand';
export default class FlowCommand<T = void> implements IFlowCommand {
    private readonly coreTab;
    private runCommandsFn;
    readonly id: number;
    readonly parent: FlowCommand | undefined;
    readonly callsitePath: ISourceCodeLocation[];
    retryNumber: number;
    get isComplete(): Promise<boolean>;
    private get commandQueue();
    get parentId(): number | undefined;
    isRunning: boolean;
    isFlowStateChanged: boolean;
    readonly options: IFlowCommandOptions;
    private readonly exitHandler?;
    private lastResult;
    constructor(coreTab: CoreTab, runCommandsFn: () => Promise<T>, exitState: IDomState | undefined, id: number, parent: FlowCommand | undefined, callsitePath: ISourceCodeLocation[], options?: IFlowCommandOptions);
    run(): Promise<T>;
    private clearCommandState;
    private setCommandState;
}
