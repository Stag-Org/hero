import IGeolocation from '@stag-org/unblocked-specification/plugin/IGeolocation';
import { IGeoIpLocation } from '../GeoIp';
/**
 * A browser language list (eg, "de-DE,de,en-US,en") for a country, chosen at random by how many people
 * there speak each candidate language. Undefined for an unknown country.
 */
export declare function pickLocaleForCountry(countryCode: string | undefined, random?: () => number): string | undefined;
/**
 * A position within a few kilometres of the location, with the accuracy a desktop browser reports for
 * a Wi-Fi based fix. Undefined when the location has no coordinates.
 */
export declare function geolocationNear(location: Pick<IGeoIpLocation, 'latitude' | 'longitude'> | null | undefined, random?: () => number): IGeolocation | undefined;
