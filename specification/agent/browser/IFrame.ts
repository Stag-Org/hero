import type ITypedEventEmitter from '@stag-org/commons/interfaces/ITypedEventEmitter';
import { IJsPath } from '@stag-org/js-path';
import { IElementInteractVerification, IInteractionGroups } from '../interact/IInteractions';
import IDevtoolsSession from './IDevtoolsSession';
import { IFrameNavigations } from './IFrameNavigations';
import IJsPathFunctions from './IJsPathFunctions';
import INavigation from './INavigation';
import { IPage } from './IPage';
import IPoint from './IPoint';
import { ILoadStatus } from './Location';
import { NavigationReason } from './NavigationReason';

export interface IFrame extends ITypedEventEmitter<IFrameEvents> {
  frameId: number; // assigned id unique to the browser context

  id: string;
  childFrames: IFrame[];
  devtoolsSession: IDevtoolsSession;
  page?: IPage;
  parentId?: string;
  name?: string;
  // unset until the frame has a document
  url?: string;
  // unset until the frame's first document starts loading
  activeLoader: INavigationLoader | undefined;
  navigationReason?: string;
  disposition?: string;
  securityOrigin: string;
  isDefaultUrl: boolean;
  isAttached: boolean;
  jsPath: IJsPathFunctions;

  navigations: IFrameNavigations;

  isOopif(): boolean;
  close(): void;
  interact(...interactionGroups: IInteractionGroups): Promise<void>;
  click(
    jsPathOrSelector: IJsPath | string,
    verification?: IElementInteractVerification,
  ): Promise<void>;
  waitForLifecycleEvent(
    event: keyof ILifecycleEvents,
    loaderId?: string,
    timeoutMs?: number,
  ): Promise<void>;

  // undefined for a child frame still on its default page, when asked for JavascriptReady
  waitForLoad(options?: {
    timeoutMs?: number;
    loadStatus?: ILoadStatus;
  }): Promise<INavigation | undefined>;

  evaluate<T>(
    expression: string,
    options?: {
      isolateFromWebPageEnvironment?: boolean;
      shouldAwaitExpression?: boolean;
      retriesWaitingForLoad?: number;
      returnByValue?: boolean;
      includeCommandLineAPI?: boolean;
      timeoutMs?: number;
    },
  ): Promise<T>;

  resolveDevtoolsNodeId(
    devtoolsBackendNodeId: number,
    resolveInIsolatedContext?: boolean,
  ): Promise<string>;

  // undefined for a main frame, or when the frame element can't be found
  getFrameElementNodePointerId(): Promise<number | undefined>;
  // undefined when the frame closes while it runs
  getNodePointerId(devtoolsNodeId: string): Promise<number | undefined>;
  evaluateOnNode<T>(nodeId: string, expression: string): Promise<T | undefined>;

  waitForScrollStop(timeoutMs?: number): Promise<[scrollX: number, scrollY: number]>;

  getContainerOffset(): Promise<IPoint>;
  outerHTML(): Promise<string>;

  setFileInputFiles(nodePointerId: number, filePaths: string[]): Promise<void>;
  toJSON(): object;
}

export interface ILifecycleEvents {
  DOMContentLoaded?: number;
  load?: number;
  init?: number;
}

export interface INavigationLoader {
  id: string;
  isNavigationComplete: boolean;
  lifecycle: ILifecycleEvents;
  // unset until the navigation has a result
  url?: string;
}

export interface IFrameManagerEvents {
  'frame-created': { frame: IFrame; loaderId: string };
  'frame-navigated': { frame: IFrame; navigatedInDocument?: boolean; loaderId: string };
}

export interface IFrameEvents {
  'frame-lifecycle': {
    frame: IFrame;
    name: string;
    loader: INavigationLoader;
    timestamp?: number;
  };
  'frame-navigated': { frame: IFrame; navigatedInDocument?: boolean; loaderId: string };
  'frame-requested-navigation': {
    frame: IFrame;
    url: string;
    reason: NavigationReason;
  };
  'frame-loader-created': {
    frame: IFrame;
    loaderId: string;
  };
}
