export type IWebGlParameterValue = string | number | boolean | number[];
/**
 * What one real GPU reported to WebGL in Chrome. Keys of parameters are the WebGL enum values given to
 * getParameter. Arrays stand for the typed arrays Chrome returns (eg, MAX_VIEWPORT_DIMS).
 */
export interface IWebGlCapture {
    parameters: Record<string, IWebGlParameterValue>;
    extensions: string[];
    shaderPrecisionFormats: Record<string, [number, number, number]>;
}
export interface IGpuCapture {
    source: string;
    webGl: IWebGlCapture;
    webGl2?: Partial<IWebGlCapture>;
}
export interface IDevice {
    id: string;
    operatingSystem: 'mac-os' | 'windows';
    minOsVersion?: number;
    maxOsVersion?: number;
    architecture: 'x86' | 'arm';
    weight: number;
    gpu: {
        vendor: string;
        renderer: string;
        capture: string;
        parameters?: Record<string, IWebGlParameterValue>;
    };
    sources: string[];
}
export interface IDeviceCatalog {
    captures: Record<string, IGpuCapture>;
    devices: IDevice[];
}
