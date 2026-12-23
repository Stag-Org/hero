import IBaseProfile from '@double-agent/collect/interfaces/IBaseProfile';
type IProfile = IBaseProfile<IProfileData>;
export default IProfile;
/**
 * No addresses are saved (profiles are public): only how the candidates' addresses compare with the connection's.
 */
export type IProfileData = {
    https?: IWebRtcData;
};
export interface IWebRtcData {
    gathered: boolean;
    hostCandidates: string[];
    publicAddress: 'matches-connection' | 'differs-from-connection' | 'none';
    stunServerAddress: 'matches-candidate' | 'differs-from-candidate' | 'not-seen';
}
