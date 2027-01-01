import AwaitedHandler, {
  IValueOrNodePointer,
  NotImplementedError,
} from '@stag-org/awaited-dom/base/AwaitedHandler';
import { IJsPath, INodePointer } from '@stag-org/js-path';
import AwaitedPath from '@stag-org/awaited-dom/base/AwaitedPath';
import Constructable from '@stag-org/awaited-dom/base/Constructable';
import IExecJsPathResult from '@stag-org/unblocked-specification/agent/browser/IExecJsPathResult';
import { getNodePointerFnName } from '@stag-org/unblocked-specification/agent/browser/IJsPathFunctions';
import StateMachine from '@stag-org/awaited-dom/base/StateMachine';
import NodeFactory from '@stag-org/awaited-dom/base/NodeFactory';
import IAwaitedOptions from '../interfaces/IAwaitedOptions';
import CoreFrameEnvironment from './CoreFrameEnvironment';

export const delegate = {
  getProperty,
  setProperty,
  construct,
  runMethod,
  runStatic,
  createNodePointer,
  getValueOrNodePointer,
};

interface IStateHandler<TClass> {
  getState(instance: TClass): any;
  setState(instance: TClass, properties: any): void;
  className?: string;
}

const storageSymbol = Symbol.for('@ulixee/InternalAwaitedState');
export function isAwaitedNode(node: any): boolean {
  return !!node && !!node[storageSymbol];
}
// Sets up AwaitedHandler initializer hooks. See Noderdom/AwaitedDOM
AwaitedHandler.delegate = delegate;
AwaitedHandler.setStorageSymbol(storageSymbol);

async function getProperty<T, TClass>(
  stateHandler: IStateHandler<TClass>,
  instance: TClass,
  name: string,
): Promise<T> {
  if (stateHandler.className === 'Location') return runLocation(stateHandler, instance, name);
  const { awaitedPath, coreFrame, awaitedOptions } = await getAwaitedState(stateHandler, instance);
  const finalPath = awaitedPath.addProperty(instance as any, name);

  const result = await execJsPath<T>(coreFrame, awaitedOptions, finalPath.toJSON());
  return cleanResult(stateHandler, instance, result, new Error().stack ?? '');
}

// Assignment expressions cannot return a promise. Location wrappers created by
// successive document lookups share the frame promise, not their local state.
const locationOperations = new WeakMap<IAwaitedOptions['coreFrame'], Promise<unknown>>();

function runLocation<T, TClass>(
  stateHandler: IStateHandler<TClass>,
  instance: TClass,
  step: string | [string, ...unknown[]],
  isWrite = false,
): Promise<T> {
  const key = (stateHandler.getState(instance).awaitedOptions as IAwaitedOptions).coreFrame;
  const previous = locationOperations.get(key) ?? Promise.resolve();
  const pending = previous.then(async () => {
    const { awaitedPath, coreFrame, awaitedOptions } = await getAwaitedState(
      stateHandler,
      instance,
    );
    const path: IJsPath = [...awaitedPath.toJSON(), step];
    const result = await execJsPath<T>(coreFrame, awaitedOptions, path);
    return cleanResult(stateHandler, instance, result, new Error().stack ?? '');
  });
  // Read and method errors go directly to their caller. A setter has no
  // promise to await, so surface a failed write on the next Location operation.
  const tail = isWrite ? pending : pending.catch(() => undefined);
  locationOperations.set(key, tail);
  void tail.then(
    () => {
      if (locationOperations.get(key) === tail) locationOperations.delete(key);
    },
    () => undefined,
  );
  return pending;
}

function setProperty<T, TClass>(
  stateHandler: IStateHandler<TClass>,
  instance: TClass,
  name: string,
  value: T,
): void {
  if (stateHandler.className === 'Location') {
    void runLocation(
      stateHandler,
      instance,
      ['__setLocationProperty__', name, String(value)],
      true,
    );
    return;
  }
  stateHandler.setState(instance, { [name]: value });
}

async function runMethod<T, TClass>(
  stateHandler: IStateHandler<TClass>,
  instance: TClass,
  name: string,
  args: any[],
): Promise<T> {
  if (stateHandler.className === 'Location')
    return runLocation(stateHandler, instance, [name, ...args]);
  const { awaitedPath, coreFrame, awaitedOptions } = await getAwaitedState(stateHandler, instance);
  while (args.length && args[args.length - 1] === undefined) args.pop();
  const finalPath = awaitedPath.addMethod(instance as any, name, ...args);
  const assigned = name === 'assignedElements' || name === 'assignedNodes';
  // These Web IDL objects expose methods and prototype getters. Preserve the
  // result of this invocation, including the individual rectangles of a list.
  const wrapResult =
    name === 'getBoundingClientRect' ||
    name === 'getClientRects' ||
    name === 'slice' ||
    name === 'convertToBlob';
  const path =
    assigned || wrapResult ? finalPath.addMethod(instance as any, getNodePointerFnName) : finalPath;
  const result = await execJsPath<T>(coreFrame, awaitedOptions, path.toJSON());
  if (result?.nodePointer && !result.pathError) {
    if (assigned) {
      return ((result.nodePointer.iterableItems ?? []) as INodePointer[]).map(node =>
        createInstanceWithNodePointer(stateHandler, finalPath, awaitedOptions, node),
      ) as T;
    }
    if (wrapResult || (result.value == null && !result.nodePointer.iterableItems)) {
      return createInstanceWithNodePointer(
        stateHandler,
        finalPath,
        awaitedOptions,
        result.nodePointer,
      ) as unknown as T;
    }
  }
  return cleanResult(stateHandler, instance, result, new Error().stack ?? '');
}

async function createNodePointer<TClass>(
  stateHandler: IStateHandler<TClass>,
  instance: TClass,
): Promise<INodePointer | undefined> {
  const { awaitedPath, coreFrame, awaitedOptions } = await getAwaitedState(stateHandler, instance);
  const finalPath = awaitedPath.addMethod(instance as any, getNodePointerFnName);

  const result = await execJsPath<null>(coreFrame, awaitedOptions, finalPath.toJSON());
  return result?.nodePointer ?? undefined;
}

// one round trip that returns the value, or the node pointer when the path ends at a node or collection
async function getValueOrNodePointer<T, TClass>(
  stateHandler: IStateHandler<TClass>,
  instance: TClass,
): Promise<IValueOrNodePointer<T>> {
  const { awaitedPath, coreFrame, awaitedOptions } = await getAwaitedState(stateHandler, instance);
  const finalPath = awaitedPath.addMethod(instance as any, getNodePointerFnName);

  const result = await execJsPath<T>(coreFrame, awaitedOptions, finalPath.toJSON());
  const value = cleanResult(stateHandler, instance, result, new Error().stack ?? '');
  return { value, nodePointer: result?.nodePointer ?? undefined };
}

function runStatic<T, TClass>(
  stateHandler: IStateHandler<TClass>,
  _klass: Constructable<TClass>,
  name: string,
): T {
  throw new NotImplementedError(`${stateHandler.className}.${name} static method not implemented`);
}

function construct<TClass>(self: AwaitedHandler<TClass>): TClass {
  throw new NotImplementedError(`${self.className} constructor not implemented`);
}

export async function getAwaitedState<TClass>(
  stateHandler: IStateHandler<TClass>,
  instance: TClass,
): Promise<{
  awaitedPath: AwaitedPath;
  coreFrame: CoreFrameEnvironment;
  awaitedOptions: IAwaitedOptions;
}> {
  const state = stateHandler.getState(instance);
  await awaitRemoteInitializer(state);
  const awaitedPath = state.awaitedPath as AwaitedPath;
  const awaitedOptions = state.awaitedOptions as IAwaitedOptions;
  const awaitedCoreFrame = await awaitedOptions.coreFrame;
  return { awaitedPath, coreFrame: awaitedCoreFrame, awaitedOptions };
}

// the nested paths created here: no other object is sent as one
// Keep ownership off the wire. A lazy method path can be reused after its
// arguments have already been converted to nested paths.
const jsPathArgs = new WeakMap<object, Promise<CoreFrameEnvironment> | undefined>();

export function getAwaitedPathAsMethodArg(
  awaitedPath: AwaitedPath,
  owner?: Promise<CoreFrameEnvironment>,
): { $$jsPath: IJsPath } {
  const arg = { $$jsPath: awaitedPath.toJSON() };
  convertJsPathArgs(arg.$$jsPath);
  jsPathArgs.set(arg, owner);
  return arg;
}

export function createInstanceWithNodePointer<TClass>(
  stateHandler: IStateHandler<TClass>,
  awaitedPath: AwaitedPath,
  awaitedOptions: IAwaitedOptions,
  nodePointer: INodePointer,
): TClass {
  const createNewInstance =
    NodeFactory.instanceCreatorsByName[`create${nodePointer.type}`] ??
    NodeFactory.instanceCreatorsByName.createSuperNode;
  const newPath = awaitedPath.withNodeId(awaitedPath.parent, nodePointer.id);
  const element = createNewInstance(newPath, awaitedOptions);
  stateHandler.setState(element, {
    nodePointer,
  });
  NodeFactory.deferThen(element, stateHandler.getState(element));
  return element;
}

const { getState: getAwaitedPathState } = StateMachine<
  any,
  { awaitedPath?: AwaitedPath; awaitedOptions?: IAwaitedOptions }
>();

export function convertJsPathArgs(path: IJsPath): void {
  for (const part of path) {
    // if part is method call, see if any params need to be remotely initialized first
    if (!Array.isArray(part)) continue;

    for (let i = 0; i < part.length; i += 1) {
      const param = part[i];
      if (typeof param === 'object') {
        if (Array.isArray(param)) {
          convertJsPathArgs(param);
        } else {
          const { awaitedPath, awaitedOptions } = getAwaitedPathState(param);
          if (awaitedPath) {
            part[i] = getAwaitedPathAsMethodArg(awaitedPath, awaitedOptions?.coreFrame);
          } else if (param && '$$jsPath' in param && !jsPathArgs.has(param)) {
            throw new TypeError(
              "A method argument can't have a $$jsPath property: Hero uses it to send a node as a nested path.",
            );
          }
        }
      }
    }
  }
}

function collectArgumentFrames(path: IJsPath, frames: Set<Promise<CoreFrameEnvironment>>): void {
  for (const step of path) {
    if (!Array.isArray(step)) continue;
    for (const arg of step) {
      if (Array.isArray(arg)) collectArgumentFrames(arg, frames);
      else if (arg && typeof arg === 'object' && jsPathArgs.has(arg)) {
        const owner = jsPathArgs.get(arg);
        if (owner) frames.add(owner);
        collectArgumentFrames((arg as { $$jsPath: IJsPath }).$$jsPath, frames);
      }
    }
  }
}

// A lazy path and all its descendants share the same method step by identity.
// Two calls with identical arguments produce distinct steps and distinct effects.
const savedCalls = new WeakMap<object, Promise<IExecJsPathResult<null>>>();

function hasStatefulSteps(path: IJsPath): boolean {
  return path.some(
    step =>
      Array.isArray(step) &&
      (step[0] === 'iterateNext' ||
        step[0] === 'insertCell' ||
        step.some(arg => jsPathArgs.has(arg) && hasStatefulSteps(arg.$$jsPath))),
  );
}

async function resolveStatefulSteps(
  frame: CoreFrameEnvironment,
  path: IJsPath,
): Promise<IJsPath | null> {
  const resolved: IJsPath = [];
  for (const step of path) {
    if (!Array.isArray(step)) {
      resolved.push(step);
      continue;
    }
    const [name, ...args] = step;
    for (let i = 0; i < args.length; i += 1) {
      const arg = args[i];
      if (!arg || !jsPathArgs.has(arg) || !hasStatefulSteps(arg.$$jsPath)) continue;
      const nested = await resolveStatefulSteps(frame, arg.$$jsPath);
      args[i] = nested ? getAwaitedPathAsMethodArg(new AwaitedPath(null, ...nested)) : null;
    }
    if (name !== 'iterateNext' && name !== 'insertCell') {
      resolved.push([name, ...args]);
      continue;
    }
    let call = savedCalls.get(step);
    if (!call) {
      while (args.length && args[args.length - 1] === undefined) args.pop();
      call = frame.execJsPath<null>([...resolved, [name, ...args], [getNodePointerFnName]]);
      savedCalls.set(step, call);
    }
    const result = await call;
    if (result.pathError) throw new Error(result.pathError.error);
    if (!result.nodePointer) return null;
    resolved.splice(0, resolved.length, result.nodePointer.id);
  }
  return resolved;
}

export async function execJsPath<T>(
  coreFrame: CoreFrameEnvironment,
  awaitedOptions: IAwaitedOptions,
  path: IJsPath,
): Promise<IExecJsPathResult<T>> {
  convertJsPathArgs(path);
  const owners = new Set<Promise<CoreFrameEnvironment>>();
  collectArgumentFrames(path, owners);
  owners.delete(awaitedOptions.coreFrame);
  if (owners.size && (await Promise.all(owners)).some(owner => owner !== coreFrame)) {
    throw new TypeError('A DOM method cannot use a node from another frame.');
  }
  if (hasStatefulSteps(path)) {
    const resolved = await resolveStatefulSteps(coreFrame, path);
    if (!resolved) return { value: null as T, nodePointer: null };
    path = resolved;
  }
  return await coreFrame.execJsPath<T>(path);
}

export function cleanResult<T, TClass>(
  stateHandler: IStateHandler<TClass>,
  instance: TClass,
  result: IExecJsPathResult<T>,
  startStack: string,
): T {
  // awaited-dom resolves a missing result as null, whatever DOM type T is declared as
  if (!result) return null as T;

  if (result.nodePointer) {
    stateHandler.setState(instance, {
      nodePointer: result.nodePointer,
    });
  }
  if (result?.pathError) {
    const error = new Error(result.pathError.error);
    error.name = 'InjectedScriptError';
    (error as any).pathState = result.pathError.pathState;
    error.stack = startStack.replace('Error:', '').trim();
    throw error;
  }
  return result.value;
}

async function awaitRemoteInitializer(state: IAwaitedOptions): Promise<void> {
  if (state?.remoteInitializerPromise) {
    await state.remoteInitializerPromise;
  }
}
