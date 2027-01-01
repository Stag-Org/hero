import IDeviceProfile from '@stag-org/unblocked-specification/plugin/IDeviceProfile';
import IUserAgentOption from '@stag-org/unblocked-specification/plugin/IUserAgentOption';
import { IBoundLog } from '@stag-org/commons/interfaces/ILog';
import { IDeviceHardware } from '../Devices';
export interface IDeviceSession {
    userAgentOption: IUserAgentOption;
    architecture?: string;
    logger?: IBoundLog;
    random?: () => number;
}
/**
 * Fills in the device a session reports: GPU, cores, memory, heap limit and disk all come from one
 * product of the device catalog (devices/devices.json). Values the caller set, or a restored user profile
 * holds, are kept.
 *
 * Returns the hardware picked for the session (with the screen its viewport should use), or undefined
 * when no catalog device fits the session.
 */
export default function configureDeviceProfile(deviceProfile: IDeviceProfile, session?: IDeviceSession): IDeviceHardware | undefined;
