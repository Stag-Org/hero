import IDevtoolsSession from '@stag-org/unblocked-specification/agent/browser/IDevtoolsSession';
import IResolvedEmulationProfile from '../IResolvedEmulationProfile';

export default async function setActiveAndFocused(
  emulationProfile: IResolvedEmulationProfile,
  devtools: IDevtoolsSession,
): Promise<void> {
  await devtools.send('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(err => err);
}
