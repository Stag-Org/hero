import IResolvedEmulationProfile from '../IResolvedEmulationProfile';
import ITcpSettings from '@stag-org/unblocked-specification/agent/net/ITcpSettings';
import getTcpSettingsForOs from '../utils/getTcpSettingsForOs';

export default function configureSessionTcp(
  emulationProfile: IResolvedEmulationProfile,
  settings: ITcpSettings,
): void {
  const { operatingSystemCleanName, operatingSystemVersion } = emulationProfile.userAgentOption;
  const tcpSettings = getTcpSettingsForOs(operatingSystemCleanName, operatingSystemVersion);
  if (tcpSettings) {
    settings.tcpTtl = tcpSettings.ttl;
    settings.tcpWindowSize = tcpSettings.windowSize;
  }
}
