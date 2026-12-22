import IScriptRunMeta from '@stag-org/hero-interfaces/IScriptInvocationMeta';
export default class ScriptInvocationMeta {
    static getScriptInvocationMeta(defaults?: Partial<IScriptRunMeta>): IScriptRunMeta;
}
