import { IJsPath } from '@stag-org/js-path';

export default interface IJsPathEventTarget {
  addEventListener(
    jsPath: IJsPath | null | undefined,
    eventType: string,
    listenerFn: (...args: any[]) => any,
    options?: unknown,
  ): Promise<void>;

  removeEventListener(
    jsPath: IJsPath | null | undefined,
    eventType: string,
    listenerFn: (...args: any[]) => any,
  ): Promise<void>;
}
