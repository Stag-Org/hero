import IBaseProfile from '@double-agent/collect/interfaces/IBaseProfile';
type IProfile = IBaseProfile<IProfileData>;
export default IProfile;
export type IProfileData = {
    https?: {
        attempted: boolean;
        quicVersion?: string;
    };
};
