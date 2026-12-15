import IEmulationProfile from '@stag-org/unblocked-specification/plugin/IEmulationProfile';

/**
 * An emulation profile after DefaultBrowserEmulator.shouldActivate (or the caller) chose its browser, and the
 * agent's plugins filled in its options: what every emulator helper works with.
 */
type IResolvedEmulationProfile<T = any> = IEmulationProfile<T> &
  Required<
    Pick<IEmulationProfile<T>, 'userAgentOption' | 'browserEngine' | 'deviceProfile' | 'options'>
  >;

export default IResolvedEmulationProfile;

export function assertResolvedProfile<T>(
  profile: IEmulationProfile<T>,
): asserts profile is IResolvedEmulationProfile<T> {
  if (
    !profile.userAgentOption ||
    !profile.browserEngine ||
    !profile.deviceProfile ||
    !profile.options
  ) {
    throw new Error(
      'DefaultBrowserEmulator needs an emulation profile with a userAgentOption, browserEngine, deviceProfile and options',
    );
  }
}
