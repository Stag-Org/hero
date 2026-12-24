import IBaseProfile from '@double-agent/collect/interfaces/IBaseProfile';

type IProfile = IBaseProfile<IProfileData>;

export default IProfile;

export interface IProfileData {
  windowSize: number;
  ttl: number;
  // read with tcpdump since 2026-12 (#148); older profiles don't have them
  ipVersion?: 4 | 6;
  options?: string[];
  mss?: number;
  windowScale?: number;
  // the SYN asks for ECN (macOS 26 does)
  ecn?: boolean;
  ja4t?: string;
}
