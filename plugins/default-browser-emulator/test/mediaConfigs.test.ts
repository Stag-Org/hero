import * as Helpers from '@stag-org/unblocked-agent-testing/helpers';
import { ITestKoaServer } from '@stag-org/unblocked-agent-testing/helpers';
import { defaultBrowserEngine, defaultHooks } from '@stag-org/unblocked-agent-testing/browserUtils';
import { Browser } from '@stag-org/unblocked-agent';
import BrowserContext from '@stag-org/unblocked-agent/lib/BrowserContext';
import { TestLogger } from '@stag-org/unblocked-agent-testing';
import DomOverridesBuilder from '../lib/DomOverridesBuilder';
import { InjectedScript } from '../interfaces/IBrowserEmulatorConfig';

let browser: Browser;
let httpServer: ITestKoaServer;
let context: BrowserContext;
beforeAll(async () => {
  browser = new Browser(defaultBrowserEngine, defaultHooks);
  Helpers.onClose(() => browser.close(), true);
  await browser.launch();
  context = await browser.newContext({ logger: TestLogger.forTest(module) });
  Helpers.onClose(() => context.close().catch(() => null), true);
  httpServer = await Helpers.runKoaServer(true);
});
afterAll(Helpers.afterAll);
afterEach(Helpers.afterEach);

async function read(
  name: InjectedScript,
  args: any,
  expression: string,
  hostScript?: string,
): Promise<any> {
  const builder = new DomOverridesBuilder();
  builder.add(name, args);
  const page = await context.newPage();
  Helpers.onClose(() => page.close());
  // makes this Chrome answer like another host, before the emulator
  const script = `${hostScript ?? ''};\n${builder.build('page').script}`;
  await page.addNewDocumentScript(script, false);
  await page.goto(httpServer.baseUrl);
  return await page.evaluate<any>(expression);
}

const yes = { supported: true, smooth: true, powerEfficient: true };
const mediaArgs = {
  decoding: { h264: yes, vp8: yes, hevc: yes, aac: yes },
  webRtcEncoding: { h264: yes },
  webCodecs: {
    VideoEncoder: { h264: true, 'h264-hardware': true },
    VideoDecoder: { h264: true, hevc: true },
  },
};
const mediaQuestions = `(async () => {
  const video = (type, contentType) => ({
    type,
    video: { contentType, width: 1920, height: 1080, bitrate: 5000000, framerate: 30 },
  });
  const decodes = async config => (await navigator.mediaCapabilities.decodingInfo(config)).supported;
  const encodes = async config => (await VideoEncoder.isConfigSupported(config)).supported;
  // level 3.1 is too low for 4K
  const tooLarge = { codec: 'avc1.42001f', width: 3840, height: 2160, bitrate: 5000000, framerate: 30 };
  const good = { codec: 'avc1.640028', width: 1920, height: 1080, bitrate: 5000000, framerate: 30 };
  return {
    tooLarge: await encodes(tooLarge),
    tooLargeHardware: await encodes({ ...tooLarge, hardwareAcceleration: 'prefer-hardware' }),
    good: await encodes(good),
    goodHardware: await encodes({ ...good, hardwareAcceleration: 'prefer-hardware' }),
    vp8InMp4: await decodes(video('media-source', 'video/mp4; codecs="vp8"')),
    vp8InWebm: await decodes(video('media-source', 'video/webm; codecs="vp8"')),
    withBadAudio: await decodes({
      ...video('media-source', 'video/mp4; codecs="hvc1.1.6.L120.90"'),
      audio: { contentType: 'audio/webm; codecs="mp4a.40.2"' },
    }),
    hevc: await decodes(video('file', 'video/mp4; codecs="hvc1.1.6.L120.90"')),
    hevcDecoder: (await VideoDecoder.isConfigSupported({ codec: 'hvc1.1.6.L120.90' })).supported,
  };
})()`;
const mediaExpected = {
  tooLarge: false,
  tooLargeHardware: false,
  good: true,
  goodHardware: true,
  vp8InMp4: false,
  vp8InWebm: true,
  withBadAudio: false,
  hevc: true,
  hevcDecoder: true,
};

test('configs Chrome rejects for another reason than a missing codec stay unsupported', async () => {
  const { hevc, hevcDecoder } = await read(
    InjectedScript.MEDIA_CAPABILITIES,
    {
      decoding: {},
      webRtcEncoding: {},
      webCodecs: {},
    },
    mediaQuestions,
  );
  // HEVC is only claimed where this Chrome has it
  expect(await read(InjectedScript.MEDIA_CAPABILITIES, mediaArgs, mediaQuestions)).toEqual({
    ...mediaExpected,
    hevc,
    hevcDecoder,
  });
});

test('an encoder the host lacks gets the emulated answer, HEVC it lacks stays unsupported', async () => {
  // a host with no HEVC and no hardware encoder
  const hostScript = `{
    const no = { supported: false, smooth: false, powerEfficient: false };
    const { decodingInfo } = MediaCapabilities.prototype;
    MediaCapabilities.prototype.decodingInfo = function (config) {
      if (/hvc1/.test(config.video?.contentType)) return Promise.resolve({ ...no });
      return decodingInfo.call(this, config);
    };
    const decoder = VideoDecoder.isConfigSupported;
    VideoDecoder.isConfigSupported = config =>
      /hvc1/.test(config.codec) ? Promise.resolve({ supported: false, config }) : decoder.call(VideoDecoder, config);
    const encoder = VideoEncoder.isConfigSupported;
    VideoEncoder.isConfigSupported = config =>
      config.hardwareAcceleration === 'prefer-hardware'
        ? Promise.resolve({ supported: false, config })
        : encoder.call(VideoEncoder, config);
  }`;
  expect(
    await read(InjectedScript.MEDIA_CAPABILITIES, mediaArgs, mediaQuestions, hostScript),
  ).toEqual({ ...mediaExpected, hevc: false, hevcDecoder: false });
});

test('no media question claims HEVC on a host without it (O12.32)', async () => {
  const hostScript = `{
    const isHevc = type => /hvc1|hev1|h265/i.test(type);
    const wrap = (owner, name, isAsked, no) => {
      const original = owner[name];
      owner[name] = function (...args) {
        return isAsked(args[0]) ? no(args[0]) : original.apply(this, args);
      };
    };
    const noInfo = async () => ({ supported: false, smooth: false, powerEfficient: false });
    const noConfig = async config => ({ supported: false, config });
    wrap(MediaCapabilities.prototype, 'decodingInfo', x => isHevc(x.video?.contentType), noInfo);
    wrap(MediaCapabilities.prototype, 'encodingInfo', x => isHevc(x.video?.contentType), noInfo);
    wrap(VideoDecoder, 'isConfigSupported', x => isHevc(x.codec), noConfig);
    wrap(VideoEncoder, 'isConfigSupported', x => isHevc(x.codec), noConfig);
    wrap(HTMLMediaElement.prototype, 'canPlayType', isHevc, () => '');
    wrap(MediaRecorder, 'isTypeSupported', isHevc, () => false);
    const { getCapabilities } = RTCRtpSender;
    RTCRtpSender.getCapabilities = kind => {
      const result = getCapabilities.call(RTCRtpSender, kind);
      result.codecs = result.codecs.filter(x => !isHevc(x.mimeType));
      return result;
    };
  }`;
  const claims = `(async () => {
    const size = { width: 1280, height: 720, bitrate: 2000000, framerate: 30 };
    const info = (method, type, contentType) =>
      navigator.mediaCapabilities[method]({ type, video: { contentType, ...size } });
    const hevc = 'video/mp4; codecs="hvc1.1.6.L120.90"';
    const answers = {
      file: (await info('decodingInfo', 'file', hevc)).supported,
      mediaSource: (await info('decodingInfo', 'media-source', hevc)).supported,
      webRtcEncoding: (await info('encodingInfo', 'webrtc', 'video/h265')).supported,
      decoder: (await VideoDecoder.isConfigSupported({ codec: 'hvc1.1.6.L120.90' })).supported,
      encoder: (await VideoEncoder.isConfigSupported({ codec: 'hvc1.1.6.L120.90', ...size })).supported,
      hardwareEncoder: (await VideoEncoder.isConfigSupported({
        codec: 'hvc1.1.6.L120.90', ...size, hardwareAcceleration: 'prefer-hardware',
      })).supported,
      plays: document.createElement('video').canPlayType(hevc) !== '',
      playsRecordedType: document.createElement('video').canPlayType('video/mp4;codecs=hev1.1.6.L150.B0') !== '',
      playsWithAudio: document.createElement('video').canPlayType('video/mp4; codecs="hvc1.1.6.L120.90, mp4a.40.2"') !== '',
      records: MediaRecorder.isTypeSupported('video/mp4;codecs=hev1.1.6.L150.B0'),
      sends: RTCRtpSender.getCapabilities('video').codecs.some(x => x.mimeType === 'video/H265'),
    };
    return Object.keys(answers).filter(key => answers[key]);
  })()`;
  const types = ['video/mp4;codecs=hev1.1.6.L150.B0', 'video/mp4;codecs=mp4a.40.2'];
  const scripts: [InjectedScript, any][] = [
    [
      InjectedScript.MEDIA_CAPABILITIES,
      {
        decoding: { hevc: yes },
        webRtcEncoding: { hevc: yes },
        webCodecs: {
          VideoDecoder: { hevc: true },
          VideoEncoder: { hevc: true, 'hevc-hardware': true },
        },
      },
    ],
    [
      InjectedScript.MEDIA_TYPES,
      { playable: Object.fromEntries(types.map(x => [x, 'probably'])), recordable: types },
    ],
    [
      InjectedScript.RTC_RTP_SENDER_GETCAPABILITIES,
      {
        audioCodecs: [],
        videoCodecs: [
          { clockRate: 90000, mimeType: 'video/VP8' },
          { clockRate: 90000, mimeType: 'video/H265', sdpFmtpLine: 'level-id=180' },
        ],
      },
    ],
  ];
  for (const [name, args] of scripts) {
    expect({ name, claims: await read(name, args, claims, hostScript) }).toEqual({
      name,
      claims: [],
    });
  }
});

test('setCodecPreferences accepts every codec getCapabilities lists', async () => {
  const result = await read(
    InjectedScript.RTC_RTP_SENDER_GETCAPABILITIES,
    {
      audioCodecs: [],
      videoCodecs: [
        { clockRate: 90000, mimeType: 'video/NotOnHost', sdpFmtpLine: 'profile-id=1' },
        { clockRate: 90000, mimeType: 'video/VP8' },
        { clockRate: 90000, mimeType: 'video/rtx' },
      ],
    },
    `(async () => {
      const codecs = RTCRtpSender.getCapabilities('video').codecs;
      const attempt = async preferences => {
        const connection = new RTCPeerConnection();
        try {
          const transceiver = connection.addTransceiver('video');
          transceiver.setCodecPreferences(preferences);
          const { sdp } = await connection.createOffer();
          return [...new Set([...sdp.matchAll(/a=rtpmap:\\d+ ([^/]+)/g)].map(x => x[1]))];
        } catch (error) {
          return error.name;
        } finally {
          connection.close();
        }
      };
      return {
        listed: codecs.map(x => x.mimeType),
        all: await attempt(codecs),
        onlyMissing: (await attempt([codecs[0], codecs[2]])).includes?.('VP8'),
        unknown: await attempt([{ clockRate: 90000, mimeType: 'video/MadeUp' }]),
        native: String(RTCRtpTransceiver.prototype.setCodecPreferences),
      };
    })()`,
  );
  expect(result).toEqual({
    listed: ['video/NotOnHost', 'video/VP8', 'video/rtx'],
    all: ['VP8', 'rtx'],
    onlyMissing: true,
    unknown: 'InvalidModificationError',
    native: 'function setCodecPreferences() { [native code] }',
  });
});

test('the added camera is a MediaDeviceInfo and a new one on every call', async () => {
  const result = await read(
    InjectedScript.MEDIA_DEVICES_PROTOTYPE_ENUMERATE_DEVICES,
    { deviceId: 'device', groupId: 'group' },
    `(async () => {
      const [device] = await navigator.mediaDevices.enumerateDevices();
      device.label = 'changed';
      device.extra = 1;
      const [again] = await navigator.mediaDevices.enumerateDevices();
      let illegal;
      try { MediaDeviceInfo.prototype.deviceId; } catch (error) { illegal = error.name; }
      return {
        isMediaDeviceInfo: device instanceof MediaDeviceInfo,
        name: Object.prototype.toString.call(device),
        ownKeys: Object.keys(again),
        json: again.toJSON?.(),
        text: JSON.stringify(again),
        values: [again.kind, again.label, again.deviceId, again.groupId],
        capabilities: again.getCapabilities?.(),
        illegal,
      };
    })()`,
    'MediaDevices.prototype.enumerateDevices = () => Promise.resolve([])',
  );
  expect(result).toEqual({
    isMediaDeviceInfo: true,
    name: '[object InputDeviceInfo]',
    ownKeys: [],
    json: { deviceId: 'device', kind: 'videoinput', label: '', groupId: 'group' },
    text: '{"deviceId":"device","kind":"videoinput","label":"","groupId":"group"}',
    values: ['videoinput', '', 'device', 'group'],
    capabilities: {},
    illegal: 'TypeError',
  });
});
