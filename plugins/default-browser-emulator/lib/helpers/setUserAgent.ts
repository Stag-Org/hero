import IDevtoolsSession, {
  Protocol,
} from '@stag-org/unblocked-specification/agent/browser/IDevtoolsSession';
import IEmulationProfile from '@stag-org/unblocked-specification/plugin/IEmulationProfile';
import IUserAgentData from '../../interfaces/IUserAgentData';

export default async function setUserAgent(
  emulationProfile: IEmulationProfile,
  devtools: IDevtoolsSession,
  userAgentData: IUserAgentData,
): Promise<void> {
  // Chrome builds navigator.userAgentData and the Sec-CH-UA-* headers from this, in pages, frames and
  // workers alike. formFactors is newer than this protocol definition.
  const userAgentMetadata = userAgentData
    ? ({
        brands: userAgentData.brands,
        fullVersion: userAgentData.uaFullVersion,
        fullVersionList: userAgentData.fullVersionList,
        platform: userAgentData.platform,
        platformVersion: userAgentData.platformVersion,
        architecture: userAgentData.architecture,
        bitness: userAgentData.bitness,
        model: userAgentData.model,
        mobile: userAgentData.mobile,
        wow64: userAgentData.wow64,
        formFactors: userAgentData.formFactors,
      } as Protocol.Emulation.UserAgentMetadata)
    : undefined;
  await devtools.send('Emulation.setUserAgentOverride', {
    userAgent: emulationProfile.userAgentOption.string,
    acceptLanguage: emulationProfile.locale,
    platform: emulationProfile.windowNavigatorPlatform,
    userAgentMetadata,
  });
}
