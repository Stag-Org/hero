import IDeviceProfile from '@stag-org/unblocked-specification/plugin/IDeviceProfile';
import IUserAgentOption from '@stag-org/unblocked-specification/plugin/IUserAgentOption';
import { IBoundLog } from '@stag-org/commons/interfaces/ILog';
export interface IDeviceSession {
    userAgentOption: IUserAgentOption;
    architecture?: string;
    logger?: IBoundLog;
}
export default function configureDeviceProfile(deviceProfile: IDeviceProfile, session?: IDeviceSession): void;
