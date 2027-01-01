import AwaitedHandler from '../AwaitedHandler';
import AwaitedPath from '../AwaitedPath';
import { IImageBitmap } from '../interfaces/official';
export declare const { getState, setState }: {
    getState: (instance: IImageBitmap) => IImageBitmapProperties;
    setState: (instance: IImageBitmap, properties: Partial<IImageBitmapProperties>) => void;
};
export declare const awaitedHandler: AwaitedHandler<IImageBitmap>;
export declare function ImageBitmapGenerator(): {
    new (): {
        get height(): Promise<number>;
        get width(): Promise<number>;
        close(): Promise<void>;
    };
};
export interface IImageBitmapProperties {
    awaitedPath: AwaitedPath;
    awaitedOptions: any;
    readonly height?: Promise<number>;
    readonly width?: Promise<number>;
}
export declare const ImageBitmapPropertyKeys: string[];
export declare const ImageBitmapConstantKeys: never[];
