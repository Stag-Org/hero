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
    options: IFlowCommandOptions;
    private readonly childSlots;
    private exitHandler?;
    private lastResult;
    constructor(coreTab: CoreTab, runCommandsFn: () => Promise<T>, exitState: IDomState | undefined, id: number, parent: FlowCommand | undefined, callsitePath: ISourceCodeLocation[], options?: IFlowCommandOptions);
    nextChildSlot(key: string): number;
    prepareRetry(command: () => Promise<T>, exitState?: IDomState, options?: IFlowCommandOptions): void;
    run(): Promise<T>;
    private clearCommandState;
    private setCommandState;
}
