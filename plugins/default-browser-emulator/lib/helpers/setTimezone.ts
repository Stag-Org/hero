import IDevtoolsSession from '@stag-org/unblocked-specification/agent/browser/IDevtoolsSession';
import IResolvedEmulationProfile from '../IResolvedEmulationProfile';

export default async function setTimezone(
  emulationProfile: IResolvedEmulationProfile,
  devtools: IDevtoolsSession,
): Promise<void> {
  const { timezoneId } = emulationProfile;
  if (!timezoneId) return;
  try {
    await devtools.send('Emulation.setTimezoneOverride', { timezoneId });
  } catch (error) {
    const message = String((error as Error).message);
    if (message.includes('Timezone override is already in effect')) return;
    if (message.includes('Invalid timezone'))
      throw new Error(`Invalid timezone ID: ${timezoneId}`);
    throw error;
  }
}
