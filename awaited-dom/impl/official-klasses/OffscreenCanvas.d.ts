import { IOffscreenCanvas, IImageBitmap } from '../../base/interfaces/official';
import { IOffscreenCanvasProperties } from '../../base/official-klasses/OffscreenCanvas';
export declare const { getState, setState }: {
    getState: (instance: IOffscreenCanvas) => IOffscreenCanvasProperties;
    setState: (instance: IOffscreenCanvas, properties: Partial<IOffscreenCanvasProperties>) => void;
};
declare const OffscreenCanvasBaseClass: {
    new (_width: number, _height: number): {
        get height(): Promise<number>;
        get width(): Promise<number>;
        convertToBlob(options?: import("../../base/interfaces/official").IImageEncodeOptions): Promise<import("../../base/interfaces/official").IBlob>;
        transferToImageBitmap(): IImageBitmap;
    };
};
export default class OffscreenCanvas extends OffscreenCanvasBaseClass implements IOffscreenCanvas {
    transferToImageBitmap(): IImageBitmap;
}
export {};
