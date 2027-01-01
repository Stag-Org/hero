import { assert } from '@stag-org/commons/lib/utils';
import {
  ILoadStatus,
  ILocationTrigger,
  LoadStatus,
  LoadStatusPipeline,
  LocationStatus,
  LocationTrigger,
} from '@stag-org/unblocked-specification/agent/browser/Location';
import { NavigationReason } from '@stag-org/unblocked-specification/agent/browser/NavigationReason';
import INavigation, {
  ContentPaint,
  NavigationStatus,
} from '@stag-org/unblocked-specification/agent/browser/INavigation';
import type IResolvablePromise from '@stag-org/commons/interfaces/IResolvablePromise';
import { CanceledPromiseError } from '@stag-org/commons/interfaces/IPendingWaitEvent';
import type { IBoundLog } from '@stag-org/commons/interfaces/ILog';
import Resolvable from '@stag-org/commons/lib/Resolvable';
import type FrameNavigations from './FrameNavigations';
import type IWaitForOptions from '../interfaces/IWaitForOptions';

interface IStatusTrigger {
  status: LocationStatus;
  // resolves undefined if the frame has no navigation yet
  resolvable: IResolvablePromise<INavigation | undefined>;
  startCommandId?: number;
  waitingForLoadTimeout?: NodeJS.Timeout;
}

export default class FrameNavigationsObserver {
  // this is the default "starting" point for a wait-for location change if a previous command id is not specified
  private readonly navigations: FrameNavigations;

  private resourceIdResolvable?: IResolvablePromise<number>;
  private logger: IBoundLog;
  private readonly statusTriggers: IStatusTrigger[] = [];

  constructor(navigations: FrameNavigations) {
    this.navigations = navigations;
    this.logger = navigations.logger.createChild(module, { frameId: navigations.frame.frameId });
    navigations.on('status-change', this.onLoadStatusChange.bind(this));
  }

  public waitForLocation(
    status: ILocationTrigger,
    options: IWaitForOptions = {},
  ): Promise<INavigation | undefined> {
    assert(LocationTrigger[status], `Invalid location status: ${status}`);
    const commandMarker = this.navigations.frame.page.browserContext.commandMarker;
    commandMarker.incrementMark?.('waitForLocation');

    // determine if this location trigger has already been satisfied
    const sinceCommandId = Number.isInteger(options.sinceCommandId)
      ? options.sinceCommandId
      : commandMarker.getStartingCommandIdFor('waitForLocation');

    const trigger = this.hasLocationTrigger(status, sinceCommandId);
    this.logger.info(`Frame.waitForLocation(${status})`, {
      sinceCommandId,
      preResolved: trigger?.requestedUrl ?? false,
    });
    if (trigger) return Promise.resolve(trigger);
    // otherwise set pending
    return this.createStatusTriggeredPromise(status, options.timeoutMs, sinceCommandId);
  }

  public async waitForLoad(
    status: ILoadStatus,
    options: IWaitForOptions & { doNotIncrementMarker?: boolean } = {},
  ): Promise<INavigation | undefined> {
    assert(LoadStatus[status], `Invalid load status: ${status}`);
    if (!this.navigations.top && this.navigations.frame.isDefaultUrl) {
      await this.navigations.frame.waitForDefaultLoader();
      if (status === LoadStatus.JavascriptReady && options.sinceCommandId === undefined) {
        return;
      }
    }

    if (!options?.doNotIncrementMarker) {
      this.navigations.frame.page.browserContext.commandMarker.incrementMark?.('waitForLoad');
      this.logger.info(`Frame.waitForLoad(${status})`, options);
    }

    const top = this.navigations.top;
    if (
      top &&
      this.matchesLoadBoundary(top, options.sinceCommandId) &&
      top.statusChanges.has(status)
    ) {
      this.logger.info(`Frame.waitForLoad:resolved(${status})`, {
        url: top.requestedUrl,
        loader: top.loaderId,
        status: Object.fromEntries(top.statusChanges),
      });
      return Promise.resolve(top);
    }

    const promise = this.createStatusTriggeredPromise(
      status,
      options.timeoutMs,
      options.sinceCommandId,
    );

    if (top) this.onLoadStatusChange();
    return promise;
  }

  public async waitForNavigationResourceId(navigation?: INavigation): Promise<number | undefined> {
    const nav = navigation ?? this.navigations.top;

    this.logger.info(`Frame.waitForNavigationResourceId`, {
      url: nav?.finalUrl ?? nav?.requestedUrl,
    });
    this.resourceIdResolvable = nav?.resourceIdResolvable;
    const resourceId = await this.resourceIdResolvable?.promise;
    if (nav?.navigationError) {
      throw nav.navigationError;
    }
    return resourceId;
  }

  public cancelWaiting(cancelMessage: string): void {
    const statusPromises: IResolvablePromise[] = [];
    for (const status of this.statusTriggers) {
      clearTimeout(status.waitingForLoadTimeout);
      statusPromises.push(status.resolvable);
    }
    this.statusTriggers.length = 0;

    for (const promise of [this.resourceIdResolvable, ...statusPromises]) {
      if (!promise || promise.isResolved) continue;

      const canceled = new CanceledPromiseError(cancelMessage);
      canceled.stack += `\n${'------LOCATION'.padEnd(50, '-')}\n${promise.stack}`;
      promise.reject(canceled, true);
    }
  }

  private matchesLoadBoundary(
    navigation: INavigation | undefined,
    sinceCommandId?: number,
  ): boolean {
    return (
      sinceCommandId === undefined ||
      (navigation?.startCommandId !== undefined && navigation.startCommandId >= sinceCommandId)
    );
  }

  private onLoadStatusChange(): void {
    for (const trigger of [...this.statusTriggers]) {
      if (trigger.resolvable.isResolved) continue;

      if (trigger.status === LocationTrigger.change || trigger.status === LocationTrigger.reload) {
        const resolver = this.hasLocationTrigger(trigger.status, trigger.startCommandId);
        if (resolver) {
          this.resolvePendingTrigger(trigger, trigger.status, resolver);
        }
      } else if (!this.matchesLoadBoundary(this.navigations.top, trigger.startCommandId)) {
        clearTimeout(trigger.waitingForLoadTimeout);
      } else if (trigger.status === LoadStatus.PaintingStable) {
        this.refreshPendingLoadTrigger(trigger);
      } else {
        const top = this.navigations.top;
        const resolution = this.getResolutionStatus(trigger);
        if (resolution !== null) {
          this.resolvePendingTrigger(trigger, resolution, top);
        }
      }
    }
  }

  private getResolutionStatus(trigger: IStatusTrigger): NavigationStatus | null {
    const desiredPipeline = LoadStatusPipeline[trigger.status as keyof typeof LoadStatusPipeline];

    // otherwise just look for state changes > the trigger
    const top = this.navigations.top;
    if (!top) return null;
    for (const statusChange of top.statusChanges.keys()) {
      // don't resolve states for redirected
      if (statusChange === LoadStatus.HttpRedirected) continue;

      let pipelineStatus: number =
        LoadStatusPipeline[statusChange as keyof typeof LoadStatusPipeline];
      if (statusChange === LoadStatus.AllContentLoaded) {
        pipelineStatus = LoadStatusPipeline.AllContentLoaded;
      }
      if (pipelineStatus >= desiredPipeline) {
        return statusChange;
      }
    }
    return null;
  }

  private refreshPendingLoadTrigger(trigger: IStatusTrigger): void {
    clearTimeout(trigger.waitingForLoadTimeout);

    const { isStable, timeUntilReadyMs } = this.navigations.getPaintStableStatus();

    if (isStable) {
      this.resolvePendingTrigger(trigger, 'PaintingStable + Load', this.navigations.top);
      return;
    }

    if (timeUntilReadyMs === undefined) return;

    const scheduledFor = this.navigations.top;
    trigger.waitingForLoadTimeout = setTimeout(() => {
      const top = this.navigations.top;
      if (top !== scheduledFor || !this.matchesLoadBoundary(top, trigger.startCommandId)) return;
      const loadDate = top?.statusChanges.get(LoadStatus.AllContentLoaded);
      const contentPaintDate = top?.statusChanges.get(ContentPaint);
      this.resolvePendingTrigger(
        trigger,
        `TimeElapsed. Loaded="${loadDate}", ContentPaint="${contentPaintDate}"`,
        top,
      );
    }, timeUntilReadyMs).unref();
  }

  private resolvePendingTrigger(
    trigger: IStatusTrigger,
    resolvedWithStatus: string,
    navigation: INavigation | undefined,
  ): void {
    if (!trigger.resolvable.isResolved) {
      this.logger.info(`Resolving pending "${trigger.status}" with trigger`, {
        resolvedWithStatus,
        waitingForStatus: trigger.status,
        url: navigation?.finalUrl ?? navigation?.requestedUrl,
      });
    }

    trigger.resolvable.resolve(navigation);
    this.removeTrigger(trigger);
  }

  private removeTrigger(trigger: IStatusTrigger): void {
    clearTimeout(trigger.waitingForLoadTimeout);
    const index = this.statusTriggers.indexOf(trigger);
    if (index >= 0) this.statusTriggers.splice(index, 1);
  }

  private hasLocationTrigger(
    trigger: ILocationTrigger,
    sinceCommandId: number | undefined,
  ): INavigation | null {
    let previousLoadedNavigation: INavigation | undefined;
    for (const history of this.navigations.history) {
      // (no command id on either side: nothing matches, as `n >= undefined` is false)
      const isMatch =
        sinceCommandId !== undefined &&
        history.startCommandId !== undefined &&
        history.startCommandId >= sinceCommandId;
      const hasResponse =
        (history.statusChanges.has(LoadStatus.HttpResponded) ||
          history.statusChanges.has(LoadStatus.DomContentLoaded) ||
          history.statusChanges.has(LoadStatus.AllContentLoaded)) &&
        !history.statusChanges.has(LoadStatus.HttpRedirected);

      if (isMatch) {
        let isTriggered = false;
        if (
          trigger === LocationTrigger.reload &&
          !history.statusChanges.has(LoadStatus.HttpRedirected)
        ) {
          isTriggered = FrameNavigationsObserver.isNavigationReload(history.navigationReason);
          if (
            !isTriggered &&
            previousLoadedNavigation &&
            previousLoadedNavigation.finalUrl === history.finalUrl
          ) {
            isTriggered = previousLoadedNavigation.loaderId !== history.loaderId;
          }
        }

        // if there was a previously loaded url, use this change
        if (
          trigger === LocationTrigger.change &&
          previousLoadedNavigation &&
          previousLoadedNavigation.finalUrl !== history.finalUrl &&
          hasResponse
        ) {
          // Don't accept adding a slash as a page change
          const isInPageUrlAdjust =
            history.navigationReason === 'inPage' &&
            history.finalUrl === previousLoadedNavigation.finalUrl + '/';

          if (!isInPageUrlAdjust) isTriggered = true;
        }

        if (isTriggered) {
          this.logger.info(`Resolving waitForLocation(${trigger}) with navigation history`, {
            historyEntry: history,
            status: trigger,
            sinceCommandId,
          });
          return history;
        }
      }

      if (hasResponse) {
        previousLoadedNavigation = history;
      }
    }
    return null;
  }

  private createStatusTriggeredPromise(
    status: LocationStatus,
    timeoutMs: number | undefined,
    startCommandId?: number,
  ): Promise<INavigation | undefined> {
    const resolvable = new Resolvable<INavigation | undefined>(
      timeoutMs ?? 60e3,
      `Timeout waiting for navigation "${status}"`,
    );
    const trigger: IStatusTrigger = {
      status,
      startCommandId,
      resolvable,
    };
    this.statusTriggers.push(trigger);
    // a trigger that times out is settled: remove it, or a later wait for the same status gets its rejection
    void resolvable.promise.catch(() => this.removeTrigger(trigger));

    return resolvable.promise;
  }

  private static isNavigationReload(reason: NavigationReason | undefined): boolean {
    return reason === 'httpHeaderRefresh' || reason === 'metaTagRefresh' || reason === 'reload';
  }
}
