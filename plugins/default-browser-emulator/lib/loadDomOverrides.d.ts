import IEmulationProfile from '@stag-org/unblocked-specification/plugin/IEmulationProfile';
import IBrowserData from '../interfaces/IBrowserData';
import IUserAgentData from '../interfaces/IUserAgentData';
import DomOverridesBuilder from './DomOverridesBuilder';
import IBrowserEmulatorConfig from '../interfaces/IBrowserEmulatorConfig';
export default function loadDomOverrides(config: IBrowserEmulatorConfig, emulationProfile: IEmulationProfile, data: IBrowserData, userAgentData: IUserAgentData): DomOverridesBuilder;
/**
 * Chrome before 139 can't take formFactors in Emulation.setUserAgentOverride, and reports an empty
 * list instead of real Chrome's ["Desktop"]. Those versions get navigator.userAgentData from the
 * injected script, from the same values.
 */
export declare function canDevtoolsSetEveryClientHint(emulationProfile: IEmulationProfile): boolean;
