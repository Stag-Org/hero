import IDeviceProfile from '@stag-org/unblocked-specification/plugin/IDeviceProfile';
import { IDevice, IDeviceCatalog, IDeviceScreen } from '../interfaces/IDevice';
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
export interface IDeviceHardware {
    configuration: string;
    hardwareConcurrency: number;
    memoryGb: number;
    storageTib: number;
    screenId: string;
    screen: IDeviceScreen;
}
/**
 * Picks one product the device comes in, and its cores, memory, disk and screen. Every value comes from
 * that product's lists, weighted by how common the value is among Chrome users of the operating system.
 */
export declare function pickHardware(device: IDevice, operatingSystemVersion?: number, random?: () => number): IDeviceHardware;
/**
 * Whether a device could have these cores and memory (the values a restored user profile holds).
 */
export declare function hasConfiguration(device: IDevice, hardwareConcurrency: number, deviceMemory: number, chromeMajor: number): boolean;
/**
 * The navigator.deviceMemory and Device-Memory value of a machine with this much memory.
 *
 * Desktop Chrome reported at most 8 through Chrome 146. Chrome 147 reports 2, 4, 8, 16 and 32 ("Update
 * Device Memory API limits", https://groups.google.com/a/chromium.org/g/blink-dev/c/vXtAmrVZeDk). Chrome
 * 158 measured: 16 on a 16 GB machine. The catalog only has sizes that are powers of 2.
 */
export declare function reportedDeviceMemory(memoryGb: number, chromeMajor: number | undefined): number;
/**
 * performance.memory.jsHeapSizeLimit of Chrome on a machine with this much memory, as the fork's real
 * Chrome profiles report it (Stag-Org/browser-profile-data, browser-dom-environment): 8 GB machines
 * 2190000000 on Chrome 130 to 132, 2330000000 on 133 to 143 and 3760000000 on 158; 16 GB machines
 * 3760000000 on 130 to 158. Chrome 144 to 157 weren't measured. 4 GB and less keep Hero's earlier values.
 */
export declare function jsHeapSizeLimit(memoryGb: number, chromeMajor: number | undefined): number;
/**
 * The values Chrome rounds performance.memory and console.memory to when it doesn't report them precisely:
 * QuantizeMemorySize in third_party/blink/renderer/core/timing/memory_info.cc (100 buckets from 10 MB to about
 * 4 GB, 3 significant digits, computed in float). console.memory is always rounded; performance.memory is precise
 * in a process locked to one site (every process of desktop Chrome), except within 50 ms of a rounded read.
 */
export declare function memorySizeBuckets(): number[];
/** A memory size as Chrome reports it when it rounds (sizes above the last bucket get the last bucket). */
export declare function roundMemorySize(size: number): number;
/**
 * Whether a session must patch MemoryInfo.prototype.jsHeapSizeLimit: only when the limit Chrome reports on this machine
 * differs from the emulated device's. The patch needs a MemoryInfo object, and making one fills Chrome's per-thread
 * heap size cache at document start (#72): a page that reads performance.memory in the next 50 ms then gets rounded
 * values where Chrome reports precise ones.
 *
 * On macOS and Windows the limit follows the machine's memory (the same table as for devices). Chrome on Linux reports
 * V8's own limit (4395630592 on a 16 GB machine) where every macOS and Windows Chrome 158 reference reports 3760000000,
 * so a Linux machine always patches (#270). The references cover machines up to 32 GB, and a 48 GB Mac reports V8's
 * limit too, so a larger machine always patches as well (#304). Windows always patches: the 16 GB GitHub Windows
 * runner's Chrome 158 reports V8's limit, where the Windows references report the table's, so the table can't tell
 * what a Windows machine reports.
 */
export declare function needsHeapSizeLimitPatch(maxHeapSize: number | undefined, chromeMajor: number, hostMemoryBytes?: number, hostPlatform?: NodeJS.Platform): boolean;
export declare function getDevice(id: string | undefined): IDevice | undefined;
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
