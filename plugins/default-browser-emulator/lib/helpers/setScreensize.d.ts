import IDevtoolsSession from '@stag-org/unblocked-specification/agent/browser/IDevtoolsSession';
import { IPage } from '@stag-org/unblocked-specification/agent/browser/IPage';
import IEmulationProfile from '@stag-org/unblocked-specification/plugin/IEmulationProfile';
export default function setScreensize(emulationProfile: IEmulationProfile, page: IPage, devtools: IDevtoolsSession): Promise<void>;
