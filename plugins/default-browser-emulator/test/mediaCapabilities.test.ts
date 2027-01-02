import * as Helpers from '@stag-org/unblocked-agent-testing/helpers';
import { ITestKoaServer } from '@stag-org/unblocked-agent-testing/helpers';
import { defaultBrowserEngine, defaultHooks } from '@stag-org/unblocked-agent-testing/browserUtils';
import { Browser } from '@stag-org/unblocked-agent';
import BrowserContext from '@stag-org/unblocked-agent/lib/BrowserContext';
import { TestLogger } from '@stag-org/unblocked-agent-testing';
import DomOverridesBuilder from '../lib/DomOverridesBuilder';
import mediaAnswers from '../lib/helpers/mediaAnswers';
import { InjectedScript } from '../interfaces/IBrowserEmulatorConfig';
import { IDataCodecs } from '../interfaces/IBrowserData';

let browser: Browser;
let httpServer: ITestKoaServer;
let context: BrowserContext;
beforeEach(Helpers.beforeEach);
beforeAll(async () => {
  browser = new Browser(defaultBrowserEngine, defaultHooks);
  Helpers.onClose(() => browser.close(), true);
  await browser.launch();

  context = await browser.newContext({ logger: TestLogger.forTest(module) });
  Helpers.onClose(() => context.close().catch(), true);
  httpServer = await Helpers.runKoaServer(true);
});
afterAll(Helpers.afterAll);
afterEach(Helpers.afterEach);

// shaped like a real Chrome 158 macOS reference's browser-codecs, with VP9 turned off to show the answers win both ways
const codecs = {
  mediaCapabilities: {
    decoding: {
      'h264-1080p': 'supported=true;smooth=true;powerEfficient=true',
      'hevc-1080p': 'supported=true;smooth=true;powerEfficient=true',
      'vp9-1080p': 'supported=false;smooth=false;powerEfficient=false',
      aac: 'supported=true;smooth=true;powerEfficient=true',
    },
    encoding: {
      'webrtc-h264': 'supported=true;smooth=true;powerEfficient=true',
    },
  },
  webCodecs: {
    VideoDecoder: { hevc: 'true', vp9: 'false', av1: 'not available' },
    VideoEncoder: { hevc: 'true', 'h264-hardware': 'true' },
    AudioEncoder: { aac: 'true' },
  },
} as unknown as IDataCodecs;

// what a page asks, in a window or a worker
const questions = `(async () => {
  const file = contentType => ({
    type: 'file',
    video: { contentType, width: 1920, height: 1080, bitrate: 5000000, framerate: 30 },
  });
  const describe = info => [info.supported, info.smooth, info.powerEfficient].join(',');
  const video = codec => ({ codec, width: 1920, height: 1080, bitrate: 5000000, framerate: 30 });
  const audio = codec => ({ codec, sampleRate: 48000, numberOfChannels: 2 });
  const supported = async (Codec, config) => (await Codec.isConfigSupported(config)).supported;
  return {
    hevcFile: describe(await navigator.mediaCapabilities.decodingInfo(file('video/mp4; codecs="hvc1.1.6.L120.90"'))),
    h264File: describe(await navigator.mediaCapabilities.decodingInfo(file('video/mp4; codecs="avc1.640028"'))),
    vp9File: describe(await navigator.mediaCapabilities.decodingInfo(file('video/webm; codecs="vp09.00.40.08"'))),
    h264WithAac: describe(
      await navigator.mediaCapabilities.decodingInfo({
        ...file('video/mp4; codecs="avc1.640028"'),
        audio: { contentType: 'audio/mp4; codecs="mp4a.40.2"' },
      }),
    ),
    webRtcH264: describe(
      await navigator.mediaCapabilities.encodingInfo({
        type: 'webrtc',
        video: { contentType: 'video/h264', width: 1280, height: 720, bitrate: 2000000, framerate: 30 },
      }),
    ),
    badConfig: await navigator.mediaCapabilities.decodingInfo({}).then(
      () => 'resolved',
      error => error.constructor.name,
    ),
    hevcDecoder: await supported(VideoDecoder, { codec: 'hvc1.1.6.L120.90', codedWidth: 1920, codedHeight: 1080 }),
    vp9Decoder: await supported(VideoDecoder, { codec: 'vp09.00.40.08', codedWidth: 1920, codedHeight: 1080 }),
    hevcEncoder: await supported(VideoEncoder, video('hvc1.1.6.L120.90')),
    h264HardwareEncoder: await supported(VideoEncoder, {
      ...video('avc1.640028'),
      hardwareAcceleration: 'prefer-hardware',
    }),
    aacEncoder: await supported(AudioEncoder, audio('mp4a.40.2')),
    nativeLooking: [
      MediaCapabilities.prototype.decodingInfo,
      MediaCapabilities.prototype.encodingInfo,
      VideoDecoder.isConfigSupported,
      AudioEncoder.isConfigSupported,
    ].map(fn => Function.prototype.toString.call(fn)),
  };
})()`;

const expected = {
  hevcFile: 'true,true,true',
  h264File: 'true,true,true',
  vp9File: 'false,false,false',
  h264WithAac: 'true,true,true',
  webRtcH264: 'true,true,true',
  badConfig: 'TypeError',
  hevcDecoder: true,
  vp9Decoder: false,
  hevcEncoder: true,
  h264HardwareEncoder: true,
  aacEncoder: true,
  nativeLooking: [
    'function decodingInfo() { [native code] }',
    'function encodingInfo() { [native code] }',
    'function isConfigSupported() { [native code] }',
    'function isConfigSupported() { [native code] }',
  ],
};

test('turns recorded browser-codecs answers into answers by codec family', () => {
  expect(mediaAnswers(codecs)).toEqual({
    decoding: {
      h264: { supported: true, smooth: true, powerEfficient: true },
      hevc: { supported: true, smooth: true, powerEfficient: true },
      vp9: { supported: false, smooth: false, powerEfficient: false },
      aac: { supported: true, smooth: true, powerEfficient: true },
    },
    webRtcEncoding: { h264: { supported: true, smooth: true, powerEfficient: true } },
    webCodecs: {
      VideoDecoder: { hevc: true, vp9: false },
      VideoEncoder: { hevc: true, 'h264-hardware': true },
      AudioEncoder: { aac: true },
    },
  });
  // emulator data built before the references recorded media answers
  expect(mediaAnswers({} as IDataCodecs)).toBeUndefined();
});

test("pages and workers get the emulated machine's media answers (#269)", async () => {
  const args = mediaAnswers(codecs);

  const pageBuilder = new DomOverridesBuilder();
  pageBuilder.add(InjectedScript.MEDIA_CAPABILITIES, args, true);
  const page = await context.newPage();
  Helpers.onClose(() => page.close());
  await page.addNewDocumentScript(pageBuilder.build('page').script, false);

  const workerBuilder = new DomOverridesBuilder();
  workerBuilder.add(InjectedScript.MEDIA_CAPABILITIES, args, true);
  const workerScript = workerBuilder.build('worker').script;
  httpServer.get('/media-answers/worker.js', ctx => {
    ctx.set('content-type', 'application/javascript');
    ctx.body = `${workerScript}\n${questions}.then(postMessage, error => postMessage(String(error)));`;
  });
  httpServer.get('/media-answers', ctx => {
    ctx.body = `<html><body><script>
  window.workerAnswers = null;
  new Worker('/media-answers/worker.js').onmessage = event => (workerAnswers = event.data);
</script></body></html>`;
  });

  await page.navigate(`${httpServer.baseUrl}/media-answers`);
  await page.mainFrame.waitForLoad();
  // HEVC is only claimed where this Chrome has it (O12.32)
  const plainPage = await context.newPage();
  Helpers.onClose(() => plainPage.close());
  await plainPage.navigate(`${httpServer.baseUrl}/media-answers`);
  await plainPage.mainFrame.waitForLoad();
  const plain = await plainPage.evaluate<any>(questions);
  const expectedHere = {
    ...expected,
    hevcFile: plain.hevcFile.startsWith('true') ? expected.hevcFile : 'false,false,false',
    hevcDecoder: plain.hevcDecoder,
    hevcEncoder: plain.hevcEncoder,
  };
  expect(await page.evaluate(questions)).toEqual(expectedHere);

  let workerAnswers: any = null;
  for (let i = 0; i < 50 && !workerAnswers; i += 1) {
    await new Promise(resolve => setTimeout(resolve, 100));
    workerAnswers = await page.evaluate<any>('window.workerAnswers');
  }
  expect(workerAnswers).toEqual(expectedHere);
});
