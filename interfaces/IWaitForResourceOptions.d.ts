import IWaitForOptions from './IWaitForOptions';
export default interface IWaitForResourceOptions extends IWaitForOptions {
    throwIfTimeout?: boolean;
    /** Already returned by an earlier poll of this wait. */
    excludeResourceIds?: number[];
}
