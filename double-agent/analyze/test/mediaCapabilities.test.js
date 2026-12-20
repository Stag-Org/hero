"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const browser_codecs_1 = require("../plugins/browser-codecs");
const testPlugins_1 = require("./testPlugins");
const userAgentId = 'mac-os-26--chrome-158-0';
function codecProfile(media = {}) {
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
    expect((0, testPlugins_1.scoreAgainst)(browser_codecs_1.default, 'browser-codecs', [mac], mac)).toEqual([]);
    // a server with no GPU and no Widevine component
    const server = (0, testPlugins_1.clone)(mac);
    server.data.mediaCapabilities.decoding['h264-1080p'] =
        'supported=true;smooth=false;powerEfficient=false';
    server.data.webCodecs.VideoEncoder['h264-hardware'] = 'false';
    server.data.keySystems.widevine = 'error: NotSupportedError';
    expect((0, testPlugins_1.scoreAgainst)(browser_codecs_1.default, 'browser-codecs', [mac], server).map(x => x.checkId)).toEqual([
        'mediaCapabilities.decoding.h264-1080p:StringCheck',
        'webCodecs.VideoEncoder.h264-hardware:StringCheck',
        'keySystems.widevine:StringCheck',
    ]);
});
test('references without media capabilities expect none', () => {
    const older = codecProfile();
    const tested = codecProfile(macMedia);
    tested.data.keySystems.widevine = 'error: NotSupportedError';
    expect((0, testPlugins_1.scoreAgainst)(browser_codecs_1.default, 'browser-codecs', [older], tested)).toEqual([]);
});
//# sourceMappingURL=mediaCapabilities.test.js.map