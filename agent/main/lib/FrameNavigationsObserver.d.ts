import { ILoadStatus, ILocationTrigger } from '@stag-org/unblocked-specification/agent/browser/Location';
import INavigation from '@stag-org/unblocked-specification/agent/browser/INavigation';
import type FrameNavigations from './FrameNavigations';
import type IWaitForOptions from '../interfaces/IWaitForOptions';
export default class FrameNavigationsObserver {
    private readonly navigations;
    private resourceIdResolvable?;
    private logger;
    private readonly statusTriggers;
    constructor(navigations: FrameNavigations);
    waitForLocation(status: ILocationTrigger, options?: IWaitForOptions): Promise<INavigation | undefined>;
    waitForLoad(status: ILoadStatus, options?: IWaitForOptions & {
        doNotIncrementMarker?: boolean;
    }): Promise<INavigation | undefined>;
    waitForNavigationResourceId(navigation?: INavigation): Promise<number | undefined>;
    cancelWaiting(cancelMessage: string): void;
    private matchesLoadBoundary;
    private onLoadStatusChange;
    private getResolutionStatus;
    private refreshPendingLoadTrigger;
    private resolvePendingTrigger;
    private removeTrigger;
    private hasLocationTrigger;
    private createStatusTriggeredPromise;
    private static isNavigationReload;
}
