import IDeviceProfile from '@stag-org/unblocked-specification/plugin/IDeviceProfile';
import { IDevice, IDeviceCatalog } from '../interfaces/IDevice';
export declare const UNMASKED_VENDOR_WEBGL = 37445;
export declare const UNMASKED_RENDERER_WEBGL = 37446;
/**
 * The real devices a session can report, from devices/devices.json. See devices/README.md for where
 * the values come from and how to add a device.
 */
export declare function getDeviceCatalog(): IDeviceCatalog;
export interface IDeviceQuery {
    operatingSystem: string;
    operatingSystemVersion?: number;
    architecture?: string;
}
export declare function findDevices(query: IDeviceQuery): IDevice[];
/**
 * Picks a device for the session's operating system and architecture, more common devices more often.
 * Without a device for the exact operating system version, any version of it will do.
 */
export declare function pickDevice(query: IDeviceQuery, random?: () => number): IDevice | undefined;
export declare function getDevice(id: string): IDevice | undefined;
/**
 * Copies a device's GPU into a device profile. The values themselves are stored (not only the id), so
 * that a saved user profile keeps reporting the same GPU after the catalog changes.
 */
export declare function applyDevice(deviceProfile: IDeviceProfile, device: IDevice): void;
/**
 * The single pair every session reported before the device catalog. A user profile saved back then
 * still holds it.
 */
export declare function isLegacyDefaultGpu(parameters: IDeviceProfile['webGlParameters']): boolean;
