import IBaseProfile from '@double-agent/collect/interfaces/IBaseProfile';
type IProfile = IBaseProfile<IProfileData>;
export default IProfile;
export interface IProfileData {
    windowSize: number;
    ttl: number;
    ipVersion?: 4 | 6;
    options?: string[];
    mss?: number;
    windowScale?: number;
    ecn?: boolean;
    ja4t?: string;
}
