"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = codecPageScript;
const csv = require("csv-parse/lib/sync");
const fs_1 = require("fs");
function codecPageScript(ctx) {
    return `
<script type="text/javascript">
  const videoMimes = ${JSON.stringify(videoMimes)};
  const audioMimes = ${JSON.stringify(audioMimes)};
  const codecs = ${JSON.stringify(codecs)};
</script>
<script type="text/javascript">
(function browserCodecProbe() {
  const videoSupport = {
    recordingFormats: [],
    probablyPlays: [],
    maybePlays: []
  };
  const audioSupport = {
    recordingFormats: [],
    probablyPlays: [],
    maybePlays: []
  };

  let webRtcAudioCodecs = [];
  let webRtcVideoCodecs = [];
  
  function testCodecs() {
    const videoElt = document.createElement('video');
    const audioElt = document.createElement('audio');
    if (window["RTCRtpSender"] && RTCRtpSender.getCapabilities) {
      webRtcAudioCodecs = RTCRtpSender.getCapabilities("audio").codecs || [];
      webRtcVideoCodecs = RTCRtpSender.getCapabilities("video").codecs || [];
    }
    for (const format of audioMimes) {
      {
        const isTypeAllowed = window["MediaRecorder"] && MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(format);
        if (isTypeAllowed) audioSupport.recordingFormats.push(format);
        const canPlay = audioElt.canPlayType(format);
        if (canPlay === 'probably') audioSupport.probablyPlays.push(format);
        if (canPlay === 'maybe') audioSupport.maybePlays.push(format);
          
      }
  
      for (const codec of codecs) {
        const formatPlusCodec= format + ';codecs=' + codec;
        const isTypeAllowed = window["MediaRecorder"] && MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(formatPlusCodec);
        if (isTypeAllowed) audioSupport.recordingFormats.push(formatPlusCodec);
        const canPlay = audioElt.canPlayType(formatPlusCodec);
        if (canPlay === 'probably') audioSupport.probablyPlays.push(formatPlusCodec);
        if (canPlay === 'maybe') audioSupport.maybePlays.push(formatPlusCodec);
      }
    }
    for (const format of videoMimes) {
      {
        const isTypeAllowed = window["MediaRecorder"] && MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(format);
        if (isTypeAllowed) videoSupport.recordingFormats.push(format);
        const canPlay = videoElt.canPlayType(format);
        if (canPlay === 'probably') videoSupport.probablyPlays.push(format);
        if (canPlay === 'maybe') videoSupport.maybePlays.push(format);
          
      }
  
      for (const codec of codecs) {
        const formatPlusCodec= format + ';codecs=' + codec;
        const isTypeAllowed = window["MediaRecorder"] && MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(formatPlusCodec);
        if (isTypeAllowed) videoSupport.recordingFormats.push(formatPlusCodec);
        const canPlay = videoElt.canPlayType(formatPlusCodec);
        if (canPlay === 'probably') videoSupport.probablyPlays.push(formatPlusCodec);
        if (canPlay === 'maybe') videoSupport.maybePlays.push(formatPlusCodec);
      }
    }
  }
  const mediaConfigs = ${JSON.stringify(mediaConfigs)};

  function describeError(err) {
    return 'error: ' + (err && err.name ? err.name : String(err));
  }

  // what a real GPU decodes smoothly and power-efficiently differs from a server with none
  async function testMediaCapabilities() {
    const result = { decoding: {}, encoding: {} };
    if (!navigator.mediaCapabilities) return 'not available';
    for (const [name, config] of Object.entries(mediaConfigs.decoding)) {
      try {
        const info = await navigator.mediaCapabilities.decodingInfo(config);
        result.decoding[name] = 'supported=' + info.supported + ';smooth=' + info.smooth + ';powerEfficient=' + info.powerEfficient;
      } catch (err) {
        result.decoding[name] = describeError(err);
      }
    }
    for (const [name, config] of Object.entries(mediaConfigs.encoding)) {
      try {
        const info = await navigator.mediaCapabilities.encodingInfo(config);
        result.encoding[name] = 'supported=' + info.supported + ';smooth=' + info.smooth + ';powerEfficient=' + info.powerEfficient;
      } catch (err) {
        result.encoding[name] = describeError(err);
      }
    }
    return result;
  }

  async function testWebCodecs() {
    const result = {};
    for (const [className, configs] of Object.entries(mediaConfigs.webCodecs)) {
      result[className] = {};
      const WebCodec = window[className];
      for (const [name, config] of Object.entries(configs)) {
        if (!WebCodec || !WebCodec.isConfigSupported) {
          result[className][name] = 'not available';
          continue;
        }
        try {
          const support = await WebCodec.isConfigSupported(config);
          result[className][name] = String(support.supported);
        } catch (err) {
          result[className][name] = describeError(err);
        }
      }
    }
    return result;
  }

  async function testKeySystems() {
    const result = {};
    for (const [name, keySystem, robustness] of mediaConfigs.keySystems) {
      if (!navigator.requestMediaKeySystemAccess) {
        result[name] = 'not available';
        continue;
      }
      try {
        const access = await navigator.requestMediaKeySystemAccess(keySystem, [
          {
            initDataTypes: ['cenc'],
            videoCapabilities: [{ contentType: 'video/mp4; codecs="avc1.42E01E"', robustness }],
            audioCapabilities: [{ contentType: 'audio/mp4; codecs="mp4a.40.2"', robustness }],
          },
        ]);
        result[name] = 'supported;' + access.keySystem;
      } catch (err) {
        result[name] = describeError(err);
      }
    }
    return result;
  }

  // a call that never answers mustn't hold the page
  function withTimeout(promise) {
    return Promise.race([promise, new Promise(resolve => setTimeout(() => resolve('timeout'), 10e3))]);
  }

  const promise = new Promise(resolve => {
    if (window.requestIdleCallback) {
      requestIdleCallback(() => {
        testCodecs();
        resolve();
      });
    } else {
      setTimeout(() => {
        testCodecs();
        resolve();
      }, 100);
    }
  }).then(async () => {
    const mediaCapabilities = await withTimeout(testMediaCapabilities());
    const webCodecs = await withTimeout(testWebCodecs());
    const keySystems = await withTimeout(testKeySystems());
    return fetch('${ctx.buildUrl('/save')}', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        audioSupport,
        videoSupport,
        webRtcAudioCodecs,
        webRtcVideoCodecs,
        mediaCapabilities,
        webCodecs,
        keySystems,
      }),
    });
  });
  window.pageQueue.push(promise);
})();
</script>`;
}
const audioMimeAlternatives = csv((0, fs_1.readFileSync)(`${__dirname}/assets/mime/audio-mimetypes.csv`, 'utf8'))
    .slice(1)
    .map(x => x[1].toLowerCase())
    .filter(Boolean);
const videoMimeAlternatives = csv((0, fs_1.readFileSync)(`${__dirname}/assets/mime/video-mimetypes.csv`, 'utf8'))
    .slice(1)
    .map(x => x[1].toLowerCase())
    .filter(Boolean);
const applicationMimeAlternatives = csv((0, fs_1.readFileSync)(`${__dirname}/assets/mime/application-mimetypes.csv`, 'utf8'))
    .slice(1)
    .map(x => x[1].toLowerCase())
    .filter(Boolean);
const audioMimes = [
    ...new Set([
        'audio/flac',
        'audio/mp3',
        'audio/ogg',
        'audio/wav',
        'audio/webm',
        'audio/x-m4a',
        'audio/alac',
        'audio/amr-wb',
        'audio/amr-mb',
        'application/x-mpegurl',
        'audio/mpeg',
        ...audioMimeAlternatives,
        ...applicationMimeAlternatives,
    ]),
];
const videoMimes = [
    ...new Set([
        'video/mp4',
        'video/ogg',
        'video/quicktime',
        'video/3gpp',
        'video/3gp2',
        'video/webm',
        'video/x-m4a',
        'video/mpeg',
        'video/x-matroska',
        ...videoMimeAlternatives,
        ...applicationMimeAlternatives,
    ]),
];
const codecs = [
    'h264',
    'H264',
    'h264,vp9,opus',
    'h264,vp8,opus',
    'vp8,pcm',
    'vp8,opus',
    'vp8,vorbis',
    'vp9,pcm',
    'vp9,opus',
    'vp9,vorbis',
    'vp8',
    'vp9',
    'vp8.0',
    'vp9.0',
    'vorbis',
    'opus',
    'avc1',
    'avc1.42E01E',
    'avc1.42E01F',
    'avc1.4D401F',
    'avc1.4D4028',
    'avc1.640028',
    'avc1.640029',
    'dvhe.05.06',
    'dvhe.05.07',
    'dvhe.05.09',
    'dvhe.08.06',
    'dvhe.08.07',
    'dvhe.08.09',
    'hev1.1.6.L150.B0',
    'hev1.1.6.L153.B0',
    'hev1.2.6.L150.B0',
    'hev1.2.6.L153.B0',
    'pcm',
    '1',
    'mp3',
    'mp4a.40.2',
    'mp4a.40.5',
    'mp4a.69',
    'mp4a.6B',
    'mp4a.40.05',
    'mp4a.a5',
    'mp4a.a6',
    'ac-3',
    'ec-3',
    'mhm1.0x0D',
    'theora',
];
const videoFile = (contentType) => ({
    type: 'file',
    video: { contentType, width: 1920, height: 1080, bitrate: 5_000_000, framerate: 30 },
});
const audioFile = (contentType) => ({
    type: 'file',
    audio: { contentType, channels: 2, bitrate: 128_000, samplerate: 48_000 },
});
const videoWebRtc = (contentType) => ({
    type: 'webrtc',
    video: { contentType, width: 1280, height: 720, bitrate: 2_000_000, framerate: 30 },
});
const videoCodec = (codec) => ({ codec, codedWidth: 1920, codedHeight: 1080 });
const videoEncoder = (codec) => ({
    codec,
    width: 1920,
    height: 1080,
    bitrate: 5_000_000,
    framerate: 30,
});
const audioCodec = (codec) => ({ codec, sampleRate: 48_000, numberOfChannels: 2 });
/**
 * MediaCapabilities, WebCodecs and EME (encrypted media). Which codecs a machine decodes in hardware and which key
 * systems it has (Widevine comes as a Chrome component) differ between a desktop and a server.
 */
const mediaConfigs = {
    decoding: {
        'h264-1080p': videoFile('video/mp4; codecs="avc1.640028"'),
        'hevc-1080p': videoFile('video/mp4; codecs="hvc1.1.6.L120.90"'),
        'vp9-1080p': videoFile('video/webm; codecs="vp09.00.40.08"'),
        'av1-1080p': videoFile('video/mp4; codecs="av01.0.08M.08"'),
        aac: audioFile('audio/mp4; codecs="mp4a.40.2"'),
        opus: audioFile('audio/webm; codecs="opus"'),
        flac: audioFile('audio/flac'),
    },
    encoding: {
        'webrtc-h264': videoWebRtc('video/h264'),
        'webrtc-vp8': videoWebRtc('video/vp8'),
        'webrtc-vp9': videoWebRtc('video/vp9'),
        'webrtc-av1': videoWebRtc('video/av1'),
    },
    webCodecs: {
        VideoDecoder: {
            h264: videoCodec('avc1.640028'),
            hevc: videoCodec('hvc1.1.6.L120.90'),
            vp8: videoCodec('vp8'),
            vp9: videoCodec('vp09.00.40.08'),
            av1: videoCodec('av01.0.08M.08'),
        },
        VideoEncoder: {
            h264: videoEncoder('avc1.640028'),
            hevc: videoEncoder('hvc1.1.6.L120.90'),
            vp8: videoEncoder('vp8'),
            vp9: videoEncoder('vp09.00.40.08'),
            av1: videoEncoder('av01.0.08M.08'),
            'h264-hardware': { ...videoEncoder('avc1.640028'), hardwareAcceleration: 'prefer-hardware' },
        },
        AudioDecoder: {
            aac: audioCodec('mp4a.40.2'),
            opus: audioCodec('opus'),
            flac: audioCodec('flac'),
            mp3: audioCodec('mp3'),
        },
        AudioEncoder: {
            aac: audioCodec('mp4a.40.2'),
            opus: audioCodec('opus'),
        },
    },
    keySystems: [
        ['clearkey', 'org.w3.clearkey', ''],
        ['widevine', 'com.widevine.alpha', 'SW_SECURE_CRYPTO'],
        ['widevine-hardware', 'com.widevine.alpha', 'HW_SECURE_ALL'],
        ['playready', 'com.microsoft.playready.recommendation', ''],
        ['fairplay', 'com.apple.fps', ''],
    ],
};
//# sourceMappingURL=codecPageScript.js.map