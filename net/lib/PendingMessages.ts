import IResolvablePromise from '@stag-org/commons/interfaces/IResolvablePromise';
import { createPromise } from '@stag-org/commons/lib/utils';
import { CanceledPromiseError } from '@stag-org/commons/interfaces/IPendingWaitEvent';

export default class PendingMessages<IPayload> {
  private lastId = 0;
  private readonly pendingRequestsById = new Map<string, IResolvablePromise<IPayload>>();
  private dontCancelIds = new Set<string>();

  constructor(private marker = `\n${'------CONNECTION'.padEnd(50, '-')}\n`) {}

  public cancel(error: CanceledPromiseError, includeHooks = false): void {
    for (const id of this.pendingRequestsById.keys()) {
      if (!includeHooks && this.dontCancelIds.has(id)) {
        continue;
      }
      // Each rejection gets its own request stack. Preserve subclass fields and cause.
      const copy = Object.create(
        Object.getPrototypeOf(error),
        Object.getOwnPropertyDescriptors(error),
      );
      Object.defineProperty(copy, 'stack', {
        value: error.stack,
        writable: true,
        configurable: true,
      });
      this.reject(id, copy);
    }
  }

  public resolve(id: string, data: IPayload): void {
    this.pendingRequestsById.get(id)?.resolve(data);
    this.dontCancelIds.delete(id);
    this.pendingRequestsById.delete(id);
  }

  public reject(id: string, error: Error): void {
    const entry = this.pendingRequestsById.get(id);
    if (!entry) return;

    this.dontCancelIds.delete(id);
    this.pendingRequestsById.delete(id);

    if (!error.stack?.includes(this.marker)) {
      error.stack = `${error.stack ?? ''}${this.marker}${entry.stack}`;
    }
    entry.reject(error);
  }

  public delete(id: string): void {
    this.pendingRequestsById.get(id)?.resolve();
    this.dontCancelIds.delete(id);
    this.pendingRequestsById.delete(id);
  }

  public create(
    timeoutMs?: number,
    dontCancelId = false,
  ): { id: string; promise: Promise<IPayload> } {
    const resolvablePromise = createPromise<IPayload>(timeoutMs);
    this.lastId += 1;
    const id = this.lastId.toString();
    if (dontCancelId) {
      this.dontCancelIds.add(id);
    }
    this.pendingRequestsById.set(id, resolvablePromise);
    return { id, promise: resolvablePromise.promise };
  }
}
