export type IWebGlParameterValue = string | number | boolean | number[];

/**
 * What one real GPU reported to WebGL in Chrome. Keys of parameters are the WebGL enum values given to
 * getParameter. Arrays stand for the typed arrays Chrome returns (eg, MAX_VIEWPORT_DIMS).
 */
export interface IWebGlCapture {
  parameters: Record<string, IWebGlParameterValue>;
  // getSupportedExtensions()
  extensions: string[];
  // [rangeMin, rangeMax, precision] by "shaderType,precisionType", eg "35633,36338" (VERTEX_SHADER, HIGH_FLOAT)
  shaderPrecisionFormats: Record<string, [number, number, number]>;
}

export interface IGpuCapture {
  // where the values were read, so that anyone can check them
  source: string;
  webGl: IWebGlCapture;
  // values a WebGL 2 context reports differently, when the capture has them
  webGl2?: Partial<IWebGlCapture>;
}

export interface IDevice {
  id: string;
  operatingSystem: 'mac-os' | 'windows';
  // major operating system versions this device runs (eg, the macOS its first Mac came with)
  minOsVersion?: number;
  maxOsVersion?: number;
  // the client hint architecture of a Chrome on this device
  architecture: 'x86' | 'arm';
  // how common the device is, relative to the others of its operating system
  weight: number;
  gpu: {
    // UNMASKED_VENDOR_WEBGL and UNMASKED_RENDERER_WEBGL, exactly as Chrome reports them
    vendor: string;
    renderer: string;
    // key of the capture in "captures" that holds this GPU's WebGL values
    capture: string;
    // values of this GPU that differ from the capture
    parameters?: Record<string, IWebGlParameterValue>;
  };
  sources: string[];
}

export interface IDeviceCatalog {
  captures: Record<string, IGpuCapture>;
  devices: IDevice[];
}
