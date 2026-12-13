import { pickRandom } from '@stag-org/commons/lib/utils';
import IDeviceProfile from '@stag-org/unblocked-specification/plugin/IDeviceProfile';
import IUserAgentOption from '@stag-org/unblocked-specification/plugin/IUserAgentOption';
import { IBoundLog } from '@stag-org/commons/interfaces/ILog';
import { randomBytes } from 'crypto';
import { applyDevice, getDevice, isLegacyDefaultGpu, pickDevice } from '../Devices';

export interface IDeviceSession {
  userAgentOption: IUserAgentOption;
  // the client hint architecture the session reports
  architecture?: string;
  logger?: IBoundLog;
}

export default function configureDeviceProfile(
  deviceProfile: IDeviceProfile,
  session?: IDeviceSession,
): void {
  deviceProfile.deviceMemory ??= pickRandom([2, 4, 8]);
  deviceProfile.rtt ??= pickRandom([25, 50, 100]);
  deviceProfile.hardwareConcurrency ??= pickRandom([4, 8, 10, 12, 16, 24]);
  deviceProfile.videoDevice ??= {
    deviceId: randomBytes(32).toString('hex'),
    groupId: randomBytes(32).toString('hex'),
  };

  // values observed in real chrome instances
  deviceProfile.maxHeapSize = 4294705152;
  if (deviceProfile.deviceMemory === 4) {
    deviceProfile.maxHeapSize = 2172649472;
  } else if (deviceProfile.deviceMemory === 2) {
    deviceProfile.maxHeapSize = 1620000000;
  }

  deviceProfile.deviceStorageTib ??= pickRandom([0.5, 1, 2, 4, 8, 16]);

  if (session) configureGpu(deviceProfile, session);
}

/**
 * Gives the session the GPU of a real device that fits its operating system and architecture. GPU
 * values the caller set (or a restored user profile holds) are kept.
 */
function configureGpu(deviceProfile: IDeviceProfile, session: IDeviceSession): void {
  const isLegacy = isLegacyDefaultGpu(deviceProfile.webGlParameters);
  if (deviceProfile.webGlParameters && !isLegacy) return;

  const { userAgentOption, architecture, logger } = session;
  const chosen = deviceProfile.deviceId ? getDevice(deviceProfile.deviceId) : undefined;
  if (deviceProfile.deviceId && !chosen) {
    logger?.warn('DeviceProfile.unknownDeviceId', { deviceId: deviceProfile.deviceId });
  }
  const device =
    chosen ??
    pickDevice({
      operatingSystem: userAgentOption?.operatingSystemCleanName,
      operatingSystemVersion: Number(userAgentOption?.operatingSystemVersion?.major),
      architecture,
    });
  if (!device) {
    // the host's GPU shows through. Better than one that can't exist on this operating system.
    logger?.warn('DeviceProfile.noDeviceForOperatingSystem', {
      operatingSystem: userAgentOption?.operatingSystemCleanName,
      architecture,
    });
    if (isLegacy) delete deviceProfile.webGlParameters;
    return;
  }
  applyDevice(deviceProfile, device);
  if (isLegacy) {
    // a user profile saved before the device catalog: it gets a real device once, and keeps it
    logger?.info('DeviceProfile.replacedLegacyGpu', { deviceId: device.id });
  }
}
