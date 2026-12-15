import IResolvedEmulationProfile from '../IResolvedEmulationProfile';
import ITlsSettings from '@stag-org/unblocked-specification/agent/net/ITlsSettings';

export default function configureSessionTls(
  emulationProfile: Pick<IResolvedEmulationProfile, 'userAgentOption'>,
  settings: ITlsSettings,
): void {
  const { browserName, browserVersion, string } = emulationProfile.userAgentOption;
  settings.tlsClientHelloId = `${browserName}-${browserVersion.major}`;
  settings.proxyUseragent = string;
}
