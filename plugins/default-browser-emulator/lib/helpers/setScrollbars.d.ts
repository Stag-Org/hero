import IDevtoolsSession from '@stag-org/unblocked-specification/agent/browser/IDevtoolsSession';
import IResolvedEmulationProfile from '../IResolvedEmulationProfile';
/**
 * macOS shows overlay scrollbars that take no space, so a page measures a scrollbar width of 0 there. Windows and
 * Linux scrollbars take space. Chrome used to be launched with --hide-scrollbars for every session, which gave
 * Windows profiles a width of 0 as well (#39). Now only macOS profiles hide them, per page.
 */
export default function setScrollbars(emulationProfile: IResolvedEmulationProfile, devtools: IDevtoolsSession): Promise<void>;
