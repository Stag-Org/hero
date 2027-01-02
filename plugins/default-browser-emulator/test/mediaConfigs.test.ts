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
  expect(await read(InjectedScript.MEDIA_CAPABILITIES, mediaArgs, mediaQuestions)).toEqual(
    mediaExpected,
  );
});

test('a codec or encoder the host lacks still gets the emulated answer', async () => {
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
  ).toEqual(mediaExpected);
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
