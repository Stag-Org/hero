import { INodePointer, IJsPathError } from '@stag-org/js-path';
export default interface IExecJsPathResult<T = any> {
    value: T;
    isValueSerialized?: boolean;
    missingShadowRoot?: boolean;
    pathError?: IJsPathError;
    nodePointer?: INodePointer | null;
}
