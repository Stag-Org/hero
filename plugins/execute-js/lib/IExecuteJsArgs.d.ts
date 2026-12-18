import IJsWorld from '@stag-org/hero-interfaces/IJsWorld';
export interface IExecuteJsArgs {
    fnName: string;
    fnSerialized: string;
    args: any[];
    /** Where to run. Unset: the session's defaultJsWorld, else 'isolated'. */
    world?: IJsWorld;
}
