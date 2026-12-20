"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const Helpers = require("@stag-org/unblocked-agent-testing/helpers");
const browserUtils_1 = require("@stag-org/unblocked-agent-testing/browserUtils");
const unblocked_agent_1 = require("@stag-org/unblocked-agent");
const unblocked_agent_testing_1 = require("@stag-org/unblocked-agent-testing");
const DomOverridesBuilder_1 = require("../lib/DomOverridesBuilder");
const mediaTypes_1 = require("../lib/helpers/mediaTypes");
const IBrowserEmulatorConfig_1 = require("../interfaces/IBrowserEmulatorConfig");
let browser;
let httpServer;
let context;
beforeEach(Helpers.beforeEach);
beforeAll(async () => {
    browser = new unblocked_agent_1.Browser(browserUtils_1.defaultBrowserEngine, browserUtils_1.defaultHooks);
    Helpers.onClose(() => browser.close(), true);
    await browser.launch();
    context = await browser.newContext({ logger: unblocked_agent_testing_1.TestLogger.forTest(module) });
    Helpers.onClose(() => context.close().catch(), true);
    httpServer = await Helpers.runKoaServer(true);
    httpServer.get('/media-types', ctx => {
        ctx.body = '<html><body></body></html>';
    });
});
afterAll(Helpers.afterAll);
afterEach(Helpers.afterEach);
// a piece of a real Chrome 158 macOS reference's browser-codecs, with VP9 in WebM left out to show a "no" wins too
const codecs = {
    videoSupport: {
        recordingFormats: [
            'video/mp4;codecs=avc1.42E01E',
            'video/mp4;codecs=hev1.1.6.L150.B0',
            'video/mp4;codecs=mp4a.40.2',
            'video/webm;codecs=vp8',
        ],
        probablyPlays: [
            'video/mp4;codecs=avc1.42E01E',
            'video/mp4;codecs=hev1.1.6.L150.B0',
            'video/mp4;codecs=mp4a.40.2',
            'video/webm;codecs=vp8',
            'video/webm;codecs=opus',
        ],
        maybePlays: ['video/mp4', 'video/mp4;codecs=avc1', 'video/webm'],
    },
    audioSupport: {
        recordingFormats: ['audio/mp4;codecs=mp4a.40.2', 'audio/webm;codecs=opus'],
        probablyPlays: ['audio/mp4;codecs=mp4a.40.2', 'audio/webm;codecs=opus'],
        maybePlays: ['audio/mp4'],
    },
    webRtcAudioCodecs: [{ channels: 2, clockRate: 48000, mimeType: 'audio/opus' }],
    webRtcVideoCodecs: [
        { clockRate: 90000, mimeType: 'video/H264', sdpFmtpLine: 'profile-level-id=42e01f' },
        {
            clockRate: 90000,
            mimeType: 'video/H265',
            sdpFmtpLine: 'level-id=180;profile-id=1;tier-flag=0',
        },
    ],
};
const playTypes = [
    // asked of the real browser
    'video/mp4;codecs=hev1.1.6.L150.B0',
    'video/mp4;codecs=avc1',
    // other spellings and profiles of codecs it plays
    'video/mp4; codecs="hvc1.2.4.L120.90"',
    'video/mp4; codecs="avc1.640028, mp4a.40.2"',
    'VIDEO/MP4; codecs="avc1.4d401f"',
    // a codec family it has nowhere in WebM
    'video/webm; codecs="vp9"',
    'video/webm; codecs="vp8, vp9"',
    // Chrome knows these are wrong
    'video/mp4; codecs="avc1.zzzzzz"',
    // nothing recorded: Chrome's own answers
    'video/mp4; codecs="av01.0.05M.08"',
    'video/x-matroska; codecs="vp9"',
    'audio/ogg; codecs="vorbis"',
    'video/mp4; codecs="avc1.640028"; profiles="isom"',
    'constructor',
    '',
];
const questions = `(() => {
  const video = document.createElement('video');
  const audio = document.createElement('audio');
  const types = ${JSON.stringify(playTypes)};
  return {
    canPlay: Object.fromEntries(types.map(type => [type, video.canPlayType(type)])),
    audioElement: audio.canPlayType('video/mp4; codecs="hvc1.2.4.L120.90"'),
    canRecord: Object.fromEntries(
      [
        'video/mp4;codecs=hev1.1.6.L150.B0',
        'video/mp4; codecs="hvc1.1.6.L120.90, mp4a.40.2"',
        'audio/mp4;codecs=mp4a.40.2',
        'video/webm;codecs=vp9',
        'video/webm',
        'constructor',
        '',
      ].map(type => [type, MediaRecorder.isTypeSupported(type)]),
    ),
    webRtcVideo: RTCRtpSender.getCapabilities('video').codecs.map(x => x.mimeType),
    webRtcAudio: RTCRtpSender.getCapabilities('audio').codecs.map(x => x.mimeType),
    freshCopies: RTCRtpSender.getCapabilities('video').codecs[0] !== RTCRtpSender.getCapabilities('video').codecs[0],
    headerExtensions: RTCRtpSender.getCapabilities('video').headerExtensions.length > 0,
    unknownKind: RTCRtpSender.getCapabilities('subtitles'),
    noArgument: (() => { try { video.canPlayType(); return 'no error'; } catch (error) { return error.constructor.name; } })(),
    nativeLooking: [HTMLMediaElement.prototype.canPlayType, MediaRecorder.isTypeSupported, RTCRtpSender.getCapabilities]
      .map(fn => Function.prototype.toString.call(fn)),
  };
})()`;
async function ask(script) {
    const page = await context.newPage();
    Helpers.onClose(() => page.close());
    if (script)
        await page.addNewDocumentScript(script, false);
    await page.navigate(`${httpServer.baseUrl}/media-types`);
    await page.mainFrame.waitForLoad();
    return await page.evaluate(questions);
}
test('turns recorded browser-codecs lists into the play and record answers', () => {
    const args = (0, mediaTypes_1.default)(codecs);
    expect(args.playable).toEqual({
        'video/mp4;codecs=avc1.42E01E': 'probably',
        'video/mp4;codecs=hev1.1.6.L150.B0': 'probably',
        'video/mp4;codecs=mp4a.40.2': 'probably',
        'video/webm;codecs=vp8': 'probably',
        'video/webm;codecs=opus': 'probably',
        'video/mp4': 'maybe',
        'video/mp4;codecs=avc1': 'maybe',
        'video/webm': 'maybe',
        'audio/mp4;codecs=mp4a.40.2': 'probably',
        'audio/webm;codecs=opus': 'probably',
        'audio/mp4': 'maybe',
    });
    expect(args.recordable).toHaveLength(6);
    // emulator data with no lists
    expect((0, mediaTypes_1.default)({})).toBeUndefined();
});
test("pages get the emulated machine's media types (#282)", async () => {
    const builder = new DomOverridesBuilder_1.default();
    builder.add(IBrowserEmulatorConfig_1.InjectedScript.MEDIA_TYPES, (0, mediaTypes_1.default)(codecs));
    builder.add(IBrowserEmulatorConfig_1.InjectedScript.RTC_RTP_SENDER_GETCAPABILITIES, {
        audioCodecs: codecs.webRtcAudioCodecs,
        videoCodecs: codecs.webRtcVideoCodecs,
    });
    const plain = await ask();
    const answers = await ask(builder.build('page').script);
    expect(answers.canPlay).toEqual({
        'video/mp4;codecs=hev1.1.6.L150.B0': 'probably',
        'video/mp4;codecs=avc1': 'maybe',
        'video/mp4; codecs="hvc1.2.4.L120.90"': 'probably',
        'video/mp4; codecs="avc1.640028, mp4a.40.2"': 'probably',
        'VIDEO/MP4; codecs="avc1.4d401f"': 'probably',
        'video/webm; codecs="vp9"': '',
        'video/webm; codecs="vp8, vp9"': '',
        'video/mp4; codecs="avc1.zzzzzz"': '',
        'video/mp4; codecs="av01.0.05M.08"': plain.canPlay['video/mp4; codecs="av01.0.05M.08"'],
        'video/x-matroska; codecs="vp9"': plain.canPlay['video/x-matroska; codecs="vp9"'],
        'audio/ogg; codecs="vorbis"': plain.canPlay['audio/ogg; codecs="vorbis"'],
        'video/mp4; codecs="avc1.640028"; profiles="isom"': plain.canPlay['video/mp4; codecs="avc1.640028"; profiles="isom"'],
        constructor: '',
        '': '',
    });
    // plain Chrome on a Linux host has no HEVC
    expect(plain.canPlay['video/mp4; codecs="hvc1.2.4.L120.90"']).toBe('');
    expect(plain.canPlay['video/webm; codecs="vp9"']).toBe('probably');
    expect(answers.audioElement).toBe('probably');
    expect(answers.canRecord).toEqual({
        'video/mp4;codecs=hev1.1.6.L150.B0': true,
        'video/mp4; codecs="hvc1.1.6.L120.90, mp4a.40.2"': true,
        'audio/mp4;codecs=mp4a.40.2': true,
        'video/webm;codecs=vp9': false,
        'video/webm': plain.canRecord['video/webm'],
        constructor: false,
        '': plain.canRecord[''],
    });
    expect(plain.canRecord['audio/mp4;codecs=mp4a.40.2']).toBe(false);
    expect(answers.webRtcVideo).toEqual(['video/H264', 'video/H265']);
    expect(answers.webRtcAudio).toEqual(['audio/opus']);
    expect(answers.freshCopies).toBe(true);
    expect(answers.headerExtensions).toBe(true);
    expect(answers.unknownKind).toBeNull();
    expect(answers.noArgument).toBe('TypeError');
    expect(answers.nativeLooking).toEqual([
        'function canPlayType() { [native code] }',
        'function isTypeSupported() { [native code] }',
        'function getCapabilities() { [native code] }',
    ]);
});
//# sourceMappingURL=mediaTypes.test.js.map