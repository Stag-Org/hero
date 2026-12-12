import IDevtoolsSession from '@stag-org/unblocked-specification/agent/browser/IDevtoolsSession';
import IEmulationProfile from '@stag-org/unblocked-specification/plugin/IEmulationProfile';

export default async function setLocale(
  emulationProfile: IEmulationProfile,
  devtools: IDevtoolsSession,
): Promise<void> {
  const locale = getPrimaryLocale(emulationProfile.locale);
  if (!locale) return;
  try {
    await devtools.send('Emulation.setLocaleOverride', { locale });
  } catch (error) {
    // not installed in Chrome 80
    if (error.message.includes("'Emulation.setLocaleOverride' wasn't found")) return;
    // All pages in the same renderer share locale. All such pages belong to the same
    // context and if locale is overridden for one of them its value is the same as
    // we are trying to set so it's not a problem.
    if (error.message.includes('Another locale override is already in effect')) return;
    throw error;
  }
}

/**
 * `emulationProfile.locale` is a language list as it appears in an Accept-Language header (eg,
 * "en-US,en" or "fr-CH,fr;q=0.9"). The whole list is what `navigator.languages` and the
 * Accept-Language header need, but Emulation.setLocaleOverride takes a single locale. Given a
 * list, Chrome 143 resolves Intl to the wrong locale ("en" instead of "en-US") and newer versions
 * reject the call with "Invalid locale name".
 */
export function getPrimaryLocale(locale: string): string | undefined {
  if (!locale) return undefined;
  const [first] = locale.split(',');
  const [tag] = first.split(';');
  const primary = tag.trim();
  if (!primary || primary === '*') return undefined;
  return primary;
}
