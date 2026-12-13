import * as Fs from 'fs';
import * as Path from 'path';
import IDeviceProfile from '@stag-org/unblocked-specification/plugin/IDeviceProfile';
import { IDevice, IDeviceCatalog } from '../interfaces/IDevice';

// WebGL enums of WEBGL_debug_renderer_info
export const UNMASKED_VENDOR_WEBGL = 37445;
export const UNMASKED_RENDERER_WEBGL = 37446;

let catalog: IDeviceCatalog;

/**
 * The real devices a session can report, from devices/devices.json. See devices/README.md for where
 * the values come from and how to add a device.
 */
export function getDeviceCatalog(): IDeviceCatalog {
  catalog ??= JSON.parse(
    Fs.readFileSync(Path.join(__dirname, '..', 'devices', 'devices.json'), 'utf8'),
  );
  return catalog;
}

export interface IDeviceQuery {
  // "mac-os" or "windows", as in IUserAgentOption.operatingSystemCleanName
  operatingSystem: string;
  // major version, eg 14 for macOS 14 or 11 for Windows 11
  operatingSystemVersion?: number;
  // the client hint architecture of the session ("x86" or "arm")
  architecture?: string;
}

export function findDevices(query: IDeviceQuery): IDevice[] {
  const version = query.operatingSystemVersion;
  return getDeviceCatalog().devices.filter(device => {
    if (device.operatingSystem !== query.operatingSystem) return false;
    if (query.architecture && device.architecture !== query.architecture) return false;
    if (Number.isFinite(version)) {
      if (device.minOsVersion !== undefined && version < device.minOsVersion) return false;
      if (device.maxOsVersion !== undefined && version > device.maxOsVersion) return false;
    }
    return true;
  });
}

/**
 * Picks a device for the session's operating system and architecture, more common devices more often.
 * Without a device for the exact operating system version, any version of it will do.
 */
export function pickDevice(query: IDeviceQuery, random = Math.random): IDevice | undefined {
  let devices = findDevices(query);
  if (!devices.length) devices = findDevices({ ...query, operatingSystemVersion: undefined });
  if (!devices.length) return undefined;

  const total = devices.reduce((sum, device) => sum + device.weight, 0);
  let point = random() * total;
  for (const device of devices) {
    point -= device.weight;
    if (point < 0) return device;
  }
  return devices[devices.length - 1];
}

export function getDevice(id: string): IDevice | undefined {
  return getDeviceCatalog().devices.find(device => device.id === id);
}

/**
 * Copies a device's GPU into a device profile. The values themselves are stored (not only the id), so
 * that a saved user profile keeps reporting the same GPU after the catalog changes.
 */
export function applyDevice(deviceProfile: IDeviceProfile, device: IDevice): void {
  const capture = getDeviceCatalog().captures[device.gpu.capture];
  if (!capture) throw new Error(`Device ${device.id} names a capture that doesn't exist`);

  deviceProfile.deviceId = device.id;
  deviceProfile.webGlParameters = {
    ...capture.webGl.parameters,
    ...device.gpu.parameters,
    [UNMASKED_VENDOR_WEBGL]: device.gpu.vendor,
    [UNMASKED_RENDERER_WEBGL]: device.gpu.renderer,
  };
  deviceProfile.webGlExtensions = [...capture.webGl.extensions];
  if (capture.webGl2?.extensions) deviceProfile.webGl2Extensions = [...capture.webGl2.extensions];
  if (capture.webGl2?.parameters) deviceProfile.webGl2Parameters = { ...capture.webGl2.parameters };
  deviceProfile.webGlShaderPrecisionFormats = { ...capture.webGl.shaderPrecisionFormats };
}

/**
 * The single pair every session reported before the device catalog. A user profile saved back then
 * still holds it.
 */
export function isLegacyDefaultGpu(parameters: IDeviceProfile['webGlParameters']): boolean {
  if (!parameters) return false;
  const keys = Object.keys(parameters);
  return (
    keys.length === 2 &&
    parameters[UNMASKED_VENDOR_WEBGL] === 'Intel Inc.' &&
    parameters[UNMASKED_RENDERER_WEBGL] === 'Intel Iris OpenGL Engine'
  );
}
