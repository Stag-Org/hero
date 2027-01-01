import { CanceledPromiseError } from '../interfaces/IPendingWaitEvent';
import IResolvablePromise from '../interfaces/IResolvablePromise';
import { CodeError } from './errors';
import Resolvable from './Resolvable';
import TypedEventEmitter from './TypedEventEmitter';
import { createPromise } from './utils';
import getPrototypeOf = Reflect.getPrototypeOf;

type AsyncCallback<T> = (value?: any) => Promise<T>;

export default class Queue<TResult = any> extends TypedEventEmitter<{
  'run-completed': TResult;
  'run-error': Error;
  idle: void;
  stopped: { error?: Error };
}> {
  private limit = 1;
  public get concurrency(): number {
    return this.limit;
  }
  public set concurrency(value: number) {
    const increased = value > this.limit;
    this.limit = value;
    if (!increased) return;
    while (!this.stopDequeuing && this.queue.length && this.canRunMoreConcurrently()) {
      void this.next().catch(() => null);
    }
  }
  public idletimeMillis = 500;
  public idlePromise = createPromise();
  public get isActive(): boolean {
    return (this.activeCount > 0 || this.queue.length > 0) && !this.stopDequeuing;
  }

  public get size(): number {
    return this.queue.length;
  }

  public activeCount = 0;

  private abortPromise = new Resolvable<CanceledPromiseError>();
  private idleTimout?: NodeJS.Timeout;

  private stopDequeuing = false;

  private queue: IQueueEntry[] = [];

  constructor(
    readonly stacktraceMarker = 'QUEUE',
    concurrency?: number,
    abortSignal?: AbortSignal,
  ) {
    super();
    if (concurrency) this.concurrency = concurrency;
    void this.idlePromise.then(() => this.emit('idle'));
    if (abortSignal) {
      const abort = (): void => this.stop(new CodeError('Query aborted', 'ERR_QUERY_ABORTED'));
      if (abortSignal.aborted) abort();
      else abortSignal.addEventListener('abort', abort, { once: true });
    }
  }

  public run<T>(
    cb: AsyncCallback<T>,
    options?: { timeoutMillis?: number; priority?: number | bigint },
  ): Promise<T> {
    if (this.stopDequeuing) {
      return Promise.reject(
        this.abortPromise.resolved ?? new CanceledPromiseError('Canceling Queue Item'),
      );
    }
    const priority = BigInt(options?.priority ?? 0);
    const promise = createPromise<T>(options?.timeoutMillis);
    const entry: IQueueEntry = {
      promise,
      cb,
      priority,
      startStack: new Error('').stack?.slice(8) ?? '', // "Error: \n" is 8 chars
    };
    if (!this.queue.length || this.queue[this.queue.length - 1].priority >= priority) {
      this.queue.push(entry);
    } else {
      const index = this.getInsertionIndex(priority);
      this.queue.splice(index, 0, entry);
    }

    this.next().catch(() => null);
    return promise.promise;
  }

  public reset(): void {
    this.stop();
    this.abortPromise = new Resolvable();
    this.stopDequeuing = false;
  }

  public willStop(): void {
    this.stopDequeuing = true;
  }

  public stop(error?: CanceledPromiseError): void {
    const canceledError = error ?? new CanceledPromiseError('Canceling Queue Item');
    this.stopDequeuing = true;
    clearTimeout(this.idleTimout);
    this.abortPromise.resolve(canceledError);
    while (this.queue.length) {
      const next = this.queue.shift();
      if (!next) continue;

      // catch unhandled rejections here
      next.promise.promise.catch(() => null);
      this.reject(next, canceledError);
    }
    if (!this.activeCount) this.idlePromise.resolve();
    this.emit('stopped', { error });
  }

  public canRunMoreConcurrently(): boolean {
    return this.activeCount < this.concurrency;
  }

  public async *toGenerator(
    events?: TypedEventEmitter<{ cleanup: void }>,
  ): AsyncGenerator<TResult, void, undefined> {
    let resolvable = new Resolvable<void>();
    let running = true;
    const results: TResult[] = [];

    let failure: Error | undefined;
    const complete = (result: TResult): void => {
      results.push(result);
      resolvable.resolve();
    };
    const finish = (): void => {
      running = false;
      resolvable.resolve();
    };
    const fail = (error: Error): void => {
      if (!running) return;
      failure = error;
      cancel();
    };
    const stopped = (state: { error?: Error }): void => {
      failure ??= state?.error;
      finish();
    };
    const cancel = (): void => {
      if (!running) return;
      finish();
      results.length = 0;
      this.stop();
    };
    this.on('run-completed', complete);
    this.on('run-error', fail);
    this.on('idle', finish);
    this.on('stopped', stopped);
    events?.on('cleanup', cancel);
    try {
      while (running || results.length) {
        if (!results.length) {
          await resolvable.promise;
          resolvable = new Resolvable<void>();
        }
        while (results.length) {
          const result = results.shift();
          if (result != null) yield result;
        }
      }
      // stop() also wakes the iterator. Keep the error even when paused at yield.
      if (failure) throw failure;
    } finally {
      this.off('run-completed', complete);
      this.off('run-error', fail);
      this.off('idle', finish);
      this.off('stopped', stopped);
      events?.off('cleanup', cancel);
      cancel();
    }
  }

  private async next(): Promise<void> {
    clearTimeout(this.idleTimout);

    if (!this.canRunMoreConcurrently()) return;
    if (this.stopDequeuing) {
      if (!this.activeCount && !this.queue.length) this.idlePromise.resolve();
      return;
    }

    let next = this.queue.shift();
    // an entry that settled while it waited (its timeout expired) has no caller left: don't run it
    while (next?.promise.isResolved) next = this.queue.shift();
    if (!next) {
      if (this.activeCount === 0) {
        this.idleTimout = setTimeout(() => this.idlePromise.resolve(), this.idletimeMillis).unref();
      }
      return;
    }

    if (this.activeCount === 0 && this.idlePromise.isResolved) {
      const newPromise = createPromise();
      this.idlePromise?.resolve(newPromise.promise);
      this.idlePromise = newPromise;
      void newPromise.then(() => this.emit('idle'));
    }

    this.activeCount += 1;
    try {
      const abort = this.abortPromise;
      const res = await Promise.race([next.cb(), abort.promise]);
      if (abort.isResolved) {
        return this.reject(next, await abort.promise);
      }

      next.promise.resolve(res);
      this.emit('run-completed', res);
    } catch (error) {
      const reason = error instanceof Error ? error : new Error(String(error));
      this.reject(next, reason);
      this.emit('run-error', reason);
    } finally {
      this.activeCount -= 1;
      process.nextTick(() => this.next().catch(() => null));
    }
  }

  private reject(entry: IQueueEntry, sourceError: Error): void {
    const error = <Error>Object.create(getPrototypeOf(sourceError));
    error.message = sourceError.message;
    Object.assign(error, sourceError);

    const marker = `------${this.stacktraceMarker}`.padEnd(50, '-');
    error.stack = `${sourceError.stack}\n${marker}\n  ${entry.startStack}`;
    entry.promise.reject(error);
  }

  private getInsertionIndex(priority: bigint): number {
    for (let i = this.queue.length - 1; i >= 0; i -= 1) {
      const entry = this.queue[i];
      if (entry.priority >= priority) return i + 1;
    }
    // splice() treated the old implicit undefined as 0: keep inserting at the front.
    return 0;
  }
}

interface IQueueEntry {
  promise: IResolvablePromise;
  cb: AsyncCallback<any>;
  startStack: string;
  priority: bigint;
}
