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
/**
 * A screen at its usual scaling, in CSS pixels. The available area is the screen less the operating
 * system's taskbar or menu bar, as the emulator data recorded it (window-framing.json).
 */
export interface IDeviceScreen {
    width: number;
    height: number;
    devicePixelRatio: number;
    colorDepth: number;
    menuBarHeight?: number;
    weight: number;
    description: string;
    source: string;
}
/**
 * The products a GPU comes in (eg, "MacBook Air 13-inch (M2, 2022)"), with the values a buyer could get.
 * Every combination of the lists exists.
 */
export interface IDeviceConfiguration {
    name: string;
    minOsVersion?: number;
    maxOsVersion?: number;
    hardwareConcurrency: number[];
    memoryGb: number[];
    storageTib: number[];
    screens: string[];
    sources: string[];
}
export interface IHardwareWeights {
    hardwareConcurrency: Record<string, number>;
    memoryGb: Record<string, number>;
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
    configurations: IDeviceConfiguration[];
    sources: string[];
}
export interface IDeviceCatalog {
    captures: Record<string, IGpuCapture>;
    weights: {
        source: string;
    } & Record<IDevice['operatingSystem'], IHardwareWeights>;
    screens: Record<string, IDeviceScreen>;
    devices: IDevice[];
}
