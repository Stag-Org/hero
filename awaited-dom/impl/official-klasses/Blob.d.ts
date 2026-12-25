import { IBlob } from '../../base/interfaces/official';
import { IBlobProperties } from '../../base/official-klasses/Blob';
export declare const { getState, setState }: {
    getState: (instance: IBlob) => IBlobProperties;
    setState: (instance: IBlob, properties: Partial<IBlobProperties>) => void;
};
declare const BlobBaseClass: {
    new (_blobParts?: Iterable<import("../../base/interfaces/official").IBlobPart>, _options?: import("../../base/interfaces/official").IBlobPropertyBag): {
        get size(): Promise<number>;
        get type(): Promise<string>;
        arrayBuffer(): Promise<ArrayBuffer>;
        slice(start?: number, end?: number, contentType?: string): Promise<IBlob>;
        text(): Promise<string>;
    };
};
export default class Blob extends BlobBaseClass implements IBlob {
}
export {};
