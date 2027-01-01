import AwaitedPath from './AwaitedPath';
import AwaitedHandler from './AwaitedHandler';
import { INodePointer } from '@stag-org/js-path';

export default class NodeFactory<TClass> {
  // Resolving a thenable with itself would recurse. Hide then for the
  // resolution chain, but allow an already consumed collection to refresh.
  public static deferThen(instance: any, state: { restoreThen?: () => void }): void {
    if (typeof instance.then !== 'function') return;
    const own = Object.getOwnPropertyDescriptor(instance, 'then');
    instance.then = null;
    const restore = (): void => {
      if (state.restoreThen !== restore) return;
      delete state.restoreThen;
      if (own) Object.defineProperty(instance, 'then', own);
      else delete instance.then;
    };
    state.restoreThen = restore;
    process.nextTick(restore);
  }

  public static instanceCreatorsByName = require('../impl/create');
  private readonly getState: (instance: TClass) => IRemoteNodeProperties;
  private readonly setState: (instance: TClass, state: Partial<IRemoteNodeProperties>) => void;
  private readonly awaitedHandler: AwaitedHandler<TClass>;

  constructor(
    getState: (instance: TClass) => IRemoteNodeProperties,
    setState: (instance: TClass, state: Partial<IRemoteNodeProperties>) => void,
    awaitedHandler: AwaitedHandler<TClass>,
  ) {
    this.getState = getState;
    this.setState = setState;
    this.awaitedHandler = awaitedHandler;
  }

  public async createInstanceWithNodePointer(instance: TClass, nodePointer?: INodePointer): Promise<TClass> {
    const { awaitedOptions, awaitedPath, createInstanceName } = this.getState(instance);
    const state = nodePointer ?? (await this.awaitedHandler.createNodePointer(instance));
    if (!state?.id) {
      return null as any;
    }
    let createNewInstance = NodeFactory.instanceCreatorsByName[createInstanceName];
    if (state.type) {
      const typeCreator = NodeFactory.instanceCreatorsByName[`create${state.type}`];
      if (typeCreator) createNewInstance = typeCreator;
    }

    const newAwaitedPath = state?.id ? awaitedPath.withNodeId(awaitedPath.parent as any, state?.id) : awaitedPath;

    const newInstance = createNewInstance(newAwaitedPath, awaitedOptions) as TClass;

    this.setState(newInstance, {
      nodePointer: state,
    });

    // @ts-ignore
    newInstance.toJSON = () => {
      return {
        id: state.id,
        type: state.type,
        preview: state.preview,
      };
    };

    NodeFactory.deferThen(newInstance, this.getState(newInstance));
    return newInstance;
  }

  public getNodePointer(instance: TClass): INodePointer | undefined {
    return this.getState(instance).nodePointer;
  }
}

export interface IRemoteNodeProperties {
  awaitedPath: AwaitedPath;
  awaitedOptions: any;
  createInstanceName: string;
  nodePointer?: INodePointer;
  restoreThen?: () => void;
}
