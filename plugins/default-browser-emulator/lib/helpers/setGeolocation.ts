import { assert } from '@stag-org/commons/lib/utils';
import { IPage } from '@stag-org/unblocked-specification/agent/browser/IPage';
import IResolvedEmulationProfile from '../IResolvedEmulationProfile';
import { IFrame } from '@stag-org/unblocked-specification/agent/browser/IFrame';

/**
 * Emulates the session's geolocation. A position the caller chose also grants the geolocation
 * permission; one taken from the session's IP address does not (`grantPermission: false`), so a page
 * sees the permission prompt state a real browser has.
 */
export default function setGeolocation(
  emulationProfile: IResolvedEmulationProfile,
  pageOrFrame: IPage | IFrame,
  options: { grantPermission?: boolean } = {},
): Promise<any> | undefined {
  const location = emulationProfile.geolocation;
  if (!location) return;

  assert(Math.abs(location.latitude) <= 90, 'Latitude must be in a range from -90 to 90');
  assert(Math.abs(location.longitude) <= 180, 'Longitude must be in a range from -180 to 180');

  if (location.accuracy == null) location.accuracy = 50 - Math.floor(Math.random() * 10);
  assert(location.accuracy >= 0, 'Accuracy must be a number greater than or equal to 0');

  const browserContext =
    'browserContext' in pageOrFrame ? pageOrFrame.browserContext : pageOrFrame.page?.browserContext;
  return Promise.all([
    pageOrFrame.devtoolsSession.send('Emulation.setGeolocationOverride', {
      ...location,
    }),
    options.grantPermission === false || !browserContext
      ? null
      : browserContext.browser.devtoolsSession.send('Browser.grantPermissions', {
          permissions: ['geolocation'],
          browserContextId: browserContext.id,
        }),
  ]);
}
