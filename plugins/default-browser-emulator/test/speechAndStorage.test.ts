import * as Helpers from '@stag-org/unblocked-agent-testing/helpers';
import { defaultBrowserEngine, defaultHooks } from '@stag-org/unblocked-agent-testing/browserUtils';
import { Browser } from '@stag-org/unblocked-agent';
import { TestLogger } from '@stag-org/unblocked-agent-testing';
import DomOverridesBuilder from '../lib/DomOverridesBuilder';
import { InjectedScript } from '../interfaces/IBrowserEmulatorConfig';

let browser: Browser;
let baseUrl: string;
beforeAll(async () => {
  browser = new Browser(defaultBrowserEngine, defaultHooks);
  Helpers.onClose(() => browser.close(), true);
  await browser.launch();
  const server = await Helpers.runHttpsServer((req, res) => {
    res.setHeader('content-type', 'text/html');
    res.end('<html><body></body></html>');
  }, true);
  baseUrl = server.baseUrl;
});
afterAll(Helpers.afterAll);
afterEach(Helpers.afterEach);

async function read(
  name: InjectedScript,
  args: any,
  expression: string,
  hostScript: string,
): Promise<any> {
  const builder = new DomOverridesBuilder();
  builder.add(name, args);
  const context = await browser.newContext({ logger: TestLogger.forTest(module) });
  Helpers.onClose(() => context.close().catch(() => null));
  const page = await context.newPage();
  // makes this Chrome answer like another host, before the emulator
  const script = `${hostScript};\n${builder.build('page').script}`;
  await page.addNewDocumentScript(script, false);
  await page.goto(baseUrl);
  return await page.evaluate<any>(expression);
}

const voices = [
  { default: false, lang: 'en-US', localService: true, name: 'Samantha', voiceURI: 'Samantha' },
  { default: true, lang: 'de-DE', localService: true, name: 'Anna', voiceURI: 'Anna' },
];
const noHostVoices = 'SpeechSynthesis.prototype.getVoices = function () { return []; }';
const waitForVoices = `const waitForVoices = () => new Promise(resolve => {
  const first = speechSynthesis.getVoices();
  if (first.length) return resolve({ first: first.length, voices: first });
  speechSynthesis.onvoiceschanged = () => {
    const voices = speechSynthesis.getVoices();
    if (voices.length) resolve({ first: 0, voices });
  };
  setTimeout(() => resolve({ first: 0, voices: speechSynthesis.getVoices(), timedOut: true }), 4000);
});`;

test("a host without voices reports the profile's voices after voiceschanged", async () => {
  const result = await read(
    InjectedScript.SPEECH_SYNTHESIS_GETVOICES,
    { voices },
    `(async () => {
      ${waitForVoices}
      const { first, voices, timedOut } = await waitForVoices();
      return {
        first,
        timedOut: !!timedOut,
        names: voices.map(x => x.name),
        default: voices.find(x => x.default)?.lang,
        isVoice: voices.every(x => x instanceof SpeechSynthesisVoice),
      };
    })()`,
    noHostVoices,
  );
  expect(result).toEqual({
    first: 0,
    timedOut: false,
    names: ['Samantha', 'Anna'],
    default: 'de-DE',
    isVoice: true,
  });
});

test('a voice from getVoices() can be set on an utterance', async () => {
  // one voice of Chrome's own class, as a host that has voices lists them
  const hostScript = `SpeechSynthesis.prototype.getVoices = function () {
    return [Object.create(SpeechSynthesisVoice.prototype, { voiceURI: { value: 'Other' } })];
  }`;
  const result = await read(
    InjectedScript.SPEECH_SYNTHESIS_GETVOICES,
    { voices },
    `(() => {
      const [, voice] = speechSynthesis.getVoices();
      const attempt = fn => { try { return fn(); } catch (error) { return error.name; } };
      const utterance = new SpeechSynthesisUtterance('hi');
      const other = new SpeechSynthesisUtterance('hi');
      return {
        before: utterance.voice,
        set: attempt(() => ((utterance.voice = voice), utterance.voice === voice)),
        name: utterance.voice?.name,
        other: other.voice,
        cleared: attempt(() => ((utterance.voice = null), utterance.voice)),
        wrongType: attempt(() => (utterance.voice = {})),
        wrongThis: attempt(() => SpeechSynthesisUtterance.prototype.voice),
      };
    })()`,
    hostScript,
  );
  expect(result).toEqual({
    before: null,
    set: true,
    name: 'Anna',
    other: null,
    cleared: null,
    wrongType: 'TypeError',
    wrongThis: 'TypeError',
  });
});

test("queryUsageAndQuota calls the page's error callback", async () => {
  // stands in for a storage error, which a test can't cause in Chrome
  const hostScript = `{
    const prototype = Object.getPrototypeOf(navigator.webkitTemporaryStorage);
    const original = prototype.queryUsageAndQuota;
    prototype.queryUsageAndQuota = function (onSuccess, onError) {
      if (!window.failStorage) return original.apply(this, arguments);
      setTimeout(() => onError?.(new DOMException('failed', 'NotSupportedError')), 0);
    };
  }`;
  const result = await read(
    InjectedScript.NAVIGATOR_DEVICE_MEMORY,
    { memory: 4, storageTib: 0.5, maxHeapSize: 2172649472 },
    `(async () => {
      const storage = navigator.webkitTemporaryStorage;
      const ask = () => new Promise(resolve => {
        storage.queryUsageAndQuota((usage, quota) => resolve(quota), error => resolve(error.name));
        setTimeout(() => resolve('no callback'), 2000);
      });
      const quota = await ask();
      let noArguments;
      try { storage.queryUsageAndQuota(); } catch (error) { noArguments = error.name; }
      window.failStorage = true;
      return { quota, noArguments, failed: await ask() };
    })()`,
    hostScript,
  );
  expect(result).toEqual({
    quota: 0.25 * 1024 ** 4,
    noArguments: 'TypeError',
    failed: 'NotSupportedError',
  });
});
