import { IPage } from '@stag-org/unblocked-specification/agent/browser/IPage';
import IEmulationProfile from '@stag-org/unblocked-specification/plugin/IEmulationProfile';
import { IFrame } from '@stag-org/unblocked-specification/agent/browser/IFrame';
/**
 * Emulates the session's geolocation. A position the caller chose also grants the geolocation
 * permission; one taken from the session's IP address does not (`grantPermission: false`), so a page
 * sees the permission prompt state a real browser has.
 */
export default function setGeolocation(emulationProfile: IEmulationProfile, pageOrFrame: IPage | IFrame, options?: {
    grantPermission?: boolean;
}): Promise<any>;
