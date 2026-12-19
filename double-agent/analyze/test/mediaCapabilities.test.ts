import BrowserCodecs from '../plugins/browser-codecs';
import { clone, scoreAgainst } from './testPlugins';

const userAgentId = 'mac-os-26--chrome-158-0';

function codecProfile(media: any = {}): any {
  const support = {
    recordingFormats: [],
    probablyPlays: ['video/mp4;codecs=avc1'],
    maybePlays: [],
  };
  return {
    userAgentId,
    data: {
      audioSupport: { ...support, probablyPlays: ['audio/mp4;codecs=mp4a.40.2'] },
      videoSupport: support,
      webRtcAudioCodecs: [],
      webRtcVideoCodecs: [],
      ...media,
    },
  };
}

// as Chrome 158 on an Apple silicon Mac answers
const macMedia = {
  mediaCapabilities: {
    decoding: { 'h264-1080p': 'supported=true;smooth=true;powerEfficient=true' },
    encoding: { 'webrtc-h264': 'supported=true;smooth=true;powerEfficient=true' },
  },
  webCodecs: { VideoEncoder: { 'h264-hardware': 'true' }, AudioDecoder: { aac: 'true' } },
  keySystems: { widevine: 'supported;com.widevine.alpha', fairplay: 'error: NotSupportedError' },
};

test('media capabilities, WebCodecs and key systems match the reference', () => {
  const mac = codecProfile(macMedia);
  expect(scoreAgainst(BrowserCodecs, 'browser-codecs', [mac], mac)).toEqual([]);

  // a server with no GPU and no Widevine component
  const server = clone(mac);
  server.data.mediaCapabilities.decoding['h264-1080p'] =
    'supported=true;smooth=false;powerEfficient=false';
  server.data.webCodecs.VideoEncoder['h264-hardware'] = 'false';
  server.data.keySystems.widevine = 'error: NotSupportedError';
  expect(scoreAgainst(BrowserCodecs, 'browser-codecs', [mac], server).map(x => x.checkId)).toEqual([
    'mediaCapabilities.decoding.h264-1080p:StringCheck',
    'webCodecs.VideoEncoder.h264-hardware:StringCheck',
    'keySystems.widevine:StringCheck',
  ]);
});

test('references without media capabilities expect none', () => {
  const older = codecProfile();
  const tested = codecProfile(macMedia);
  tested.data.keySystems.widevine = 'error: NotSupportedError';
  expect(scoreAgainst(BrowserCodecs, 'browser-codecs', [older], tested)).toEqual([]);
});
