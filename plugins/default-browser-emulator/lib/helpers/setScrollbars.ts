import IDevtoolsSession from '@stag-org/unblocked-specification/agent/browser/IDevtoolsSession';
import IEmulationProfile from '@stag-org/unblocked-specification/plugin/IEmulationProfile';

/**
 * macOS shows overlay scrollbars that take no space, so a page measures a scrollbar width of 0 there. Windows and
 * Linux scrollbars take space. Chrome used to be launched with --hide-scrollbars for every session, which gave
 * Windows profiles a width of 0 as well (#39). Now only macOS profiles hide them, per page.
 */
export default async function setScrollbars(
  emulationProfile: IEmulationProfile,
  devtools: IDevtoolsSession,
): Promise<void> {
  const operatingSystem = emulationProfile.userAgentOption?.operatingSystemCleanName ?? '';
  if (!operatingSystem.startsWith('mac')) return;
  await devtools.send('Emulation.setScrollbarsHidden', { hidden: true }).catch(error => {
    // not supported by this Chrome, or the target is gone
    if (String(error?.message).includes("wasn't found")) return;
    throw error;
  });
}
