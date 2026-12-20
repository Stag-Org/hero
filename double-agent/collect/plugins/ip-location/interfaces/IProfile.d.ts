import IBaseProfile from '@double-agent/collect/interfaces/IBaseProfile';
type IProfile = IBaseProfile<IProfileData>;
export default IProfile;
/**
 * Only the comparisons are saved, not the address or its location (profiles are public).
 */
export type IProfileData = {
    https?: {
        timeZone: 'matches-ip' | 'differs-from-ip' | 'unknown';
        language: 'matches-ip-country' | 'english' | 'other' | 'unknown';
    };
};
