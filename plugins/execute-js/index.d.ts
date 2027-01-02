import type { IJsWorldOptions } from '@stag-org/hero-interfaces/IJsWorld';
import ClientPlugin from './lib/ClientPlugin';
import CorePlugin from './lib/CorePlugin';
interface IExecuteJsPlugin {
    /** Runs fn in the isolated world (or the session's defaultJsWorld), which the page can't see. */
    executeJs(expression: string | (() => any)): Promise<any>;
    executeJs<T extends any[]>(fn: (...args: T) => any, ...args: T): Promise<any>;
    /** Runs fn in the given world. Use { world: 'main' } to reach page globals and functions. */
    executeJs(options: IJsWorldOptions, expression: string | (() => any)): Promise<any>;
    executeJs<T extends any[]>(options: IJsWorldOptions, fn: (...args: T) => any, ...args: T): Promise<any>;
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
