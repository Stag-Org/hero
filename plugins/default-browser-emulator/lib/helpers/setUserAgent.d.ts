import IDevtoolsSession from '@stag-org/unblocked-specification/agent/browser/IDevtoolsSession';
import IResolvedEmulationProfile from '../IResolvedEmulationProfile';
import IUserAgentData from '../../interfaces/IUserAgentData';
export default function setUserAgent(emulationProfile: IResolvedEmulationProfile, devtools: IDevtoolsSession, userAgentData: IUserAgentData | null): Promise<void>;
