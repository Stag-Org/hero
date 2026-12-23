import IResolvedEmulationProfile from './IResolvedEmulationProfile';
import IBrowserData from '../interfaces/IBrowserData';
import IUserAgentData from '../interfaces/IUserAgentData';
import DomOverridesBuilder from './DomOverridesBuilder';
import IBrowserEmulatorConfig from '../interfaces/IBrowserEmulatorConfig';
export default function loadDomOverrides(config: IBrowserEmulatorConfig, emulationProfile: IResolvedEmulationProfile, data: IBrowserData, userAgentData: IUserAgentData | null): DomOverridesBuilder;
/**
 * Chrome before 139 can't take formFactors in Emulation.setUserAgentOverride, and reports an empty
 * list instead of real Chrome's ["Desktop"]. Those versions get navigator.userAgentData from the
 * injected script, from the same values.
 */
export declare function canDevtoolsSetEveryClientHint(emulationProfile: IResolvedEmulationProfile): boolean;
/**
 * Chrome before 158 runs a shared worker built from a blob: URL before Hero's DevTools commands reach it (measured
 * on Chrome 130 and 135; a line-0 breakpoint doesn't hold it either). Chrome 158 holds it until
 * Runtime.runIfWaitingForDebugger, so the page needs no SharedWorker wrapper, which a page can notice (#182).
 */
export declare function needsSharedWorkerBlobWrapper(emulationProfile: IResolvedEmulationProfile): boolean;
