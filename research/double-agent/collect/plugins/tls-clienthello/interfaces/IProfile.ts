import IClientHello from '@double-agent/tls-server/interfaces/IClientHello';
import IBaseProfile from '@double-agent/collect/interfaces/IBaseProfile';

type IProfile = IBaseProfile<IProfileData>;

export default IProfile;

export interface IProfileData {
  // the ClientHello of the session's first connection to the TLS server
  clientHello: IClientHello;
  // the extension code points of each connection's ClientHello, in the order sent (profiles collected since
  // DoubleAgent checks that the order is shuffled), and its JA4 (since DoubleAgent reads the raw ClientHello)
  connections?: { extensions: number[]; ja4?: string }[];
}
