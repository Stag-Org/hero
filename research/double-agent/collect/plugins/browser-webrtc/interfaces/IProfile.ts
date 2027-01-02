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
  // RTCPeerConnection exists and gathering finished or timed out
  gathered: boolean;
  // the kinds of address in host candidates, sorted: mdns (Chrome hides local addresses behind .local names), ipv4, ipv6
  hostCandidates: string[];
  // the public (server reflexive) address of the connection's IP family, as the page's JavaScript reads it. Also none
  // when the connection came from a local address and STUN reported a public one: they can't be compared
  publicAddress: 'matches-connection' | 'differs-from-connection' | 'none';
  // the address DoubleAgent's own STUN server saw for the same candidate port, compared with what the page read
  stunServerAddress: 'matches-candidate' | 'differs-from-candidate' | 'not-seen';
}
