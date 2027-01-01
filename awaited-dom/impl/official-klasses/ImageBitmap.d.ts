import { IImageBitmap } from '../../base/interfaces/official';
import { IImageBitmapProperties } from '../../base/official-klasses/ImageBitmap';
export declare const { getState, setState }: {
    getState: (instance: IImageBitmap) => IImageBitmapProperties;
    setState: (instance: IImageBitmap, properties: Partial<IImageBitmapProperties>) => void;
};
declare const ImageBitmapBaseClass: {
    new (): {
        get height(): Promise<number>;
        get width(): Promise<number>;
        close(): Promise<void>;
    };
};
export default class ImageBitmap extends ImageBitmapBaseClass implements IImageBitmap {
}
export {};
