export interface IIpLocation {
    timeZone?: string;
    longitude?: number;
    countryCode?: string;
}
export interface IBrowserLocale {
    timeZone?: string;
    timezoneOffset?: number;
    languages?: string[];
}
export declare function compareLocation(ip: IIpLocation | null, browser: IBrowserLocale, now?: Date): {
    timeZone: 'matches-ip' | 'differs-from-ip' | 'unknown';
    language: 'matches-ip-country' | 'english' | 'other' | 'unknown';
};
export declare function offsetOfTimeZone(timeZone: string, date: Date): number | undefined;
