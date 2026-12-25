import IBaseProfile from '@double-agent/collect/interfaces/IBaseProfile';
import IWebRTCCodec from './IWebRTCCodec';
import ICodecSupport from './ICodecSupport';

type IProfile = IBaseProfile<IProfileData>;

export default IProfile;

export interface IProfileData {
  audioSupport: ICodecSupport;
  videoSupport: ICodecSupport;
  webRtcVideoCodecs: IWebRTCCodec[];
  webRtcAudioCodecs: IWebRTCCodec[];
  // added in 2026-12; older profiles don't have them. Each value is a short result string, eg
  // "supported=true;smooth=true;powerEfficient=true", "true", "supported;com.widevine.alpha" or "error: NotSupportedError"
  mediaCapabilities?:
    { decoding: Record<string, string>; encoding: Record<string, string> } | string;
  webCodecs?: Record<string, Record<string, string>> | string;
  keySystems?: Record<string, string> | string;
}
