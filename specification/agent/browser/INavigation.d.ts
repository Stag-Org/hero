import type IResolvablePromise from '@stag-org/commons/interfaces/IResolvablePromise';
import { NavigationReason } from './NavigationReason';
import { ILoadStatus } from './Location';
export default interface INavigation {
    id: number;
    documentNavigationId?: number | null;
    frameId: number;
    tabId: number;
    resourceId?: number;
    resourceIdResolvable: IResolvablePromise<number>;
    browserRequestId?: string;
    doctype?: string;
    loaderId?: string;
    navigationError?: Error;
    startCommandId: number | undefined;
    requestedUrl: string;
    initiatedTime: number;
    navigationReason?: NavigationReason;
    finalUrl?: string | null;
    statusChanges: Map<NavigationStatus, number>;
}
export declare const ContentPaint = "ContentPaint";
export type NavigationStatus = ILoadStatus | 'ContentPaint';
