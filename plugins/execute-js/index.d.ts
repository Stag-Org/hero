import type { IJsWorldOptions } from '@stag-org/hero-interfaces/IJsWorld';
import ClientPlugin from './lib/ClientPlugin';
import CorePlugin from './lib/CorePlugin';
interface IExecuteJsPlugin {
    /** Runs fn in the isolated world (or the session's defaultJsWorld), which the page can't see. */
    executeJs<T extends any[]>(fn: string | ((...args: T) => any), ...args: T): Promise<any>;
    /** Runs fn in the given world. Use { world: 'main' } to reach page globals and functions. */
    executeJs<T extends any[]>(options: IJsWorldOptions, fn: string | ((...args: T) => any), ...args: T): Promise<any>;
}
declare module '@stag-org/hero/lib/extendables' {
    interface Hero extends IExecuteJsPlugin {
    }
    interface Tab extends IExecuteJsPlugin {
    }
    interface FrameEnvironment extends IExecuteJsPlugin {
    }
}
export { ClientPlugin, CorePlugin };
declare const _default: {
    ClientPlugin: typeof ClientPlugin;
    CorePlugin: typeof CorePlugin;
};
export default _default;
