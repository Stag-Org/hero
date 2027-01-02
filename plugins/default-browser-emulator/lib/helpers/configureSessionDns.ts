import IDnsSettings from '@stag-org/unblocked-specification/agent/net/IDnsSettings';
import IResolvedEmulationProfile from '../IResolvedEmulationProfile';

export default function configureSessionDns(
  emulationProfile: IResolvedEmulationProfile,
  settings: IDnsSettings,
): void {
  const provider = emulationProfile.dnsOverTlsProvider;
  if (!provider) return;
  const { host, servername, port } = provider;
  settings.dnsOverTlsConnection = { host, servername, port: port ?? 853 };
}
