import IDevtoolsSession from '@stag-org/unblocked-specification/agent/browser/IDevtoolsSession';
import IResolvedEmulationProfile from '../IResolvedEmulationProfile';
export default function setLocale(emulationProfile: IResolvedEmulationProfile, devtools: IDevtoolsSession): Promise<void>;
/**
 * `emulationProfile.locale` is a language list as it appears in an Accept-Language header (eg,
 * "en-US,en" or "fr-CH,fr;q=0.9"). The whole list is what `navigator.languages` and the
 * Accept-Language header need, but Emulation.setLocaleOverride takes a single locale. Given a
 * list, Chrome 143 resolves Intl to the wrong locale ("en" instead of "en-US") and newer versions
 * reject the call with "Invalid locale name".
 */
export declare function getPrimaryLocale(locale: string | undefined): string | undefined;
