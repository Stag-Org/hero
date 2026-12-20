import IBaseProfile from '@double-agent/collect/interfaces/IBaseProfile';

type IProfile = IBaseProfile<IProfileData>;

export default IProfile;

export type IProfileData = {
  https?: {
    // a QUIC Initial packet came from the page's address after the page advertised HTTP/3
    attempted: boolean;
    // its QUIC version in hex (00000001 is QUIC v1)
    quicVersion?: string;
  };
};
