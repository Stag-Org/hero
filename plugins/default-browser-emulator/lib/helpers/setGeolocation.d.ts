import { IPage } from '@stag-org/unblocked-specification/agent/browser/IPage';
import IEmulationProfile from '@stag-org/unblocked-specification/plugin/IEmulationProfile';
import { IFrame } from '@stag-org/unblocked-specification/agent/browser/IFrame';
export default function setActiveAndFocused(emulationProfile: IEmulationProfile, pageOrFrame: IPage | IFrame): Promise<any>;
