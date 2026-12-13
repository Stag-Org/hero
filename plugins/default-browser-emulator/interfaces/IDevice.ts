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

/**
 * A screen at its usual scaling, in CSS pixels. The available area is the screen less the operating
 * system's taskbar or menu bar, as the emulator data recorded it (window-framing.json).
 */
export interface IDeviceScreen {
  width: number;
  height: number;
  devicePixelRatio: number;
  colorDepth: number;
  // the menu bar beside the camera notch of a MacBook display, taller than the usual one
  menuBarHeight?: number;
  // how common the screen is among Chrome users of its operating system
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
  // physical memory. navigator.deviceMemory is derived from it (see reportedDeviceMemory)
  memoryGb: number[];
  storageTib: number[];
  // keys of IDeviceCatalog.screens
  screens: string[];
  sources: string[];
}

export interface IHardwareWeights {
  // relative weight by value, eg { 8: 23.76, 12: 25.95 }
  hardwareConcurrency: Record<string, number>;
  memoryGb: Record<string, number>;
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
  configurations: IDeviceConfiguration[];
  sources: string[];
}

export interface IDeviceCatalog {
  captures: Record<string, IGpuCapture>;
  // how common each core count and memory size is, by operating system
  weights: { source: string } & Record<IDevice['operatingSystem'], IHardwareWeights>;
  screens: Record<string, IDeviceScreen>;
  devices: IDevice[];
}
