import IViewport from '../agent/browser/IViewport';
export default interface IDeviceProfile {
    deviceMemory?: number;
    rtt?: number;
    hardwareConcurrency?: number;
    deviceStorageTib?: number;
    maxHeapSize?: number;
    videoDevice?: {
        deviceId: string;
        groupId: string;
    };
    viewport?: IViewport;
    deviceId?: string;
    webGlParameters?: Record<string, string | number | boolean | number[]>;
    webGl2Parameters?: Record<string, string | number | boolean | number[]>;
    webGlExtensions?: string[];
    webGl2Extensions?: string[];
    webGlShaderPrecisionFormats?: Record<string, [number, number, number]>;
}
