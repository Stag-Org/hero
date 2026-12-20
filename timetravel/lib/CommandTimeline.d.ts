import ICommandMeta from '@stag-org/hero-interfaces/ICommandMeta';
import INavigation from '@stag-org/unblocked-specification/agent/browser/INavigation';
import ICommandTimelineOffset from '@stag-org/hero-interfaces/ICommandTimelineOffset';
import Session from '@stag-org/hero-core/lib/Session';
import SessionDb from '@stag-org/hero-core/dbs/SessionDb';
export default class CommandTimeline<T extends ICommandMeta = ICommandMeta> {
    /** undefined when the timeline has no commands */
    readonly startTime: number | undefined;
    readonly endTime: number | undefined;
    readonly runtimeMs: number;
    readonly commands: (T & ICommandTimelineOffset)[];
    readonly navigationsById: Map<number, INavigation>;
    readonly loadedNavigations: Set<INavigation>;
    readonly firstCompletedNavigation: INavigation | undefined;
    private readonly allNavigationsById;
    constructor(commands: T[], allNavigations: INavigation[]);
    getTimestampForOffset(percentOffset: number): number;
    getTimelineOffsetForTimestamp(timestamp: number): number;
    toJSON(): unknown;
    private getTimelineOffsetForRuntimeMillis;
    private addNavigation;
    static fromSession(session: Session): CommandTimeline;
    static fromDb(db: SessionDb): CommandTimeline;
}
