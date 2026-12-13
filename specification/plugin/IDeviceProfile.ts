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
  // The catalog device the GPU, cores, memory and screen come from (default-browser-emulator
  // devices/devices.json). Set it alone to choose a device. Values set beside it are kept.
  deviceId?: string;
  // WebGL getParameter answers by enum value, eg { 37445: 'Google Inc. (Intel)' }. Arrays stand for the
  // typed arrays Chrome returns.
  webGlParameters?: Record<string, string | number | boolean | number[]>;
  // WebGL 2 answers that differ from webGlParameters
  webGl2Parameters?: Record<string, string | number | boolean | number[]>;
  // The extensions to report in WebGL 1 and WebGL 2 contexts. Only those the host browser also has are
  // reported. Unset reports the host's.
  webGlExtensions?: string[];
  webGl2Extensions?: string[];
  // getShaderPrecisionFormat answers, [rangeMin, rangeMax, precision] by "shaderType,precisionType"
  webGlShaderPrecisionFormats?: Record<string, [number, number, number]>;
}
