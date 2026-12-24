import IBaseProfile from '@double-agent/collect/interfaces/IBaseProfile';

type IProfile = IBaseProfile<IProfileData>;

export default IProfile;

/**
 * Only the comparisons are saved, not the address or its location (profiles are public).
 */
export type IProfileData = {
  https?: {
    // the browser's time zone (or its current UTC offset) against the IP's
    timeZone: 'matches-ip' | 'differs-from-ip' | 'unknown';
    // the browser's first language against the IP country's languages (English is accepted anywhere)
    language: 'matches-ip-country' | 'english' | 'other' | 'unknown';
  };
};
