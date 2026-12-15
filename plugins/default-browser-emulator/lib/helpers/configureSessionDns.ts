import IDnsSettings from '@stag-org/unblocked-specification/agent/net/IDnsSettings';
import IResolvedEmulationProfile from '../IResolvedEmulationProfile';

export default function configureSessionDns(
  emulationProfile: IResolvedEmulationProfile,
  settings: IDnsSettings,
): void {
  settings.dnsOverTlsConnection = undefined;
}
