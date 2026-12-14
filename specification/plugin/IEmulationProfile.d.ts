import type { IBoundLog } from '@stag-org/commons/interfaces/ILog';
import IUserAgentOption from './IUserAgentOption';
import IDeviceProfile from './IDeviceProfile';
import IGeolocation from './IGeolocation';
import IBrowserEngine from '../agent/browser/IBrowserEngine';
import IViewport from '../agent/browser/IViewport';
import IBrowserUserConfig from '../agent/browser/IBrowserUserConfig';
/**
 * Checks where an upstream proxy exits before the session opens its first page. The session fails with
 * an error coded ERR_UPSTREAM_PROXY_EXIT when the check fails. Needs a GeoIP resolver on the emulator.
 */
export interface IUpstreamProxyExitCheck {
    /** ISO 3166-1 alpha-2 country code the exit IP must be in (eg, US). */
    countryCode?: string;
    /** Fail when the exit IP belongs to a hosting or cloud network (eg, a "residential" proxy that isn't). */
    rejectHostingNetwork?: boolean;
}
export default interface IEmulationProfile<T = any> {
    logger?: IBoundLog;
    userAgentOption?: IUserAgentOption;
    windowNavigatorPlatform?: string;
    deviceProfile?: IDeviceProfile;
    browserEngine?: IBrowserEngine;
    options?: IEmulationOptions;
    customEmulatorConfig?: T;
    viewport?: IViewport;
    timezoneId?: string;
    locale?: string;
    upstreamProxyUrl?: string;
    upstreamProxyUseLocalDns?: boolean;
    upstreamProxyIpMask?: {
        publicIp?: string;
        proxyIp?: string;
        ipLookupService?: string;
    };
    upstreamProxyExitCheck?: IUpstreamProxyExitCheck;
    geolocation?: IGeolocation;
    dnsOverTlsProvider?: {
        host: string;
        servername: string;
        port?: number;
    };
    allowInsecureCertificates?: boolean;
}
export type IEmulationOptions = IBrowserUserConfig & Pick<IEmulationProfile, 'viewport' | 'timezoneId' | 'locale' | 'upstreamProxyIpMask' | 'upstreamProxyUseLocalDns' | 'upstreamProxyUrl' | 'upstreamProxyExitCheck' | 'geolocation' | 'dnsOverTlsProvider' | 'allowInsecureCertificates'>;
