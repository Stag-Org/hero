import type IResolvablePromise from '@stag-org/commons/interfaces/IResolvablePromise';
import { NavigationReason } from './NavigationReason';
import { ILoadStatus } from './Location';

export default interface INavigation {
  id: number;
  // the navigation that loaded the document this in-page navigation belongs to
  documentNavigationId?: number | null;
  frameId: number;
  tabId: number;
  resourceId?: number;
  resourceIdResolvable: IResolvablePromise<number>;
  browserRequestId?: string;
  doctype?: string;
  // unset for a navigation Chrome has not given a loader yet
  loaderId?: string;
  navigationError?: Error;
  // undefined for a navigation before the first command
  startCommandId: number | undefined;
  requestedUrl: string;
  initiatedTime: number;
  navigationReason?: NavigationReason;
  finalUrl?: string | null;
  statusChanges: Map<NavigationStatus, number>;
}

export const ContentPaint = 'ContentPaint';
export type NavigationStatus = ILoadStatus | 'ContentPaint';
