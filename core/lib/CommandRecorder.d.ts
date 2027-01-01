import Session from './Session';
import { ICommandableTarget } from './CommandRunner';
type AsyncFunc = (...args: any[]) => Promise<any>;
export default class CommandRecorder {
    readonly tabId: number | undefined;
    readonly frameId: number | undefined;
    readonly fnNames: Set<string>;
    private readonly fnMap;
    private logger;
    private isClosed;
    private pendingClose?;
    private owner;
    private session;
    constructor(owner: ICommandableTarget, session: Session, tabId: number | undefined, frameId: number | undefined, fns: AsyncFunc[]);
    finishSessionClose(error?: unknown): void;
    cleanup(): void;
    private runCommandFn;
}
export {};
