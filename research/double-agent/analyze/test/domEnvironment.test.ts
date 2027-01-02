import * as Path from 'path';
import DecimalLengthCheck from '../lib/checks/DecimalLengthCheck';
import Probe from '../lib/Probe';
import CheckGenerator from '../plugins/browser-dom-environment/lib/CheckGenerator';
import BrowserDom from '../plugins/browser-dom-environment';
import { extraCheckName } from '../lib/Plugin';
import { clone, scoreAgainst } from './testPlugins';

const userAgentId = 'mac-os-15--chrome-158-0';

function domProfile(navigator: any, windowExtras: any = {}): any {
  return {
    userAgentId,
    data: {
      https: {
        window: {
          _$type: 'object',
          navigator: { _$type: 'object', _$protos: ['Navigator.prototype'], ...navigator },
          ...windowExtras,
        },
      },
    },
  };
}

const realChrome = domProfile({
  webdriver: { _$type: 'boolean', _$value: false },
  language: { _$type: 'string', _$value: 'en-US' },
});

test('navigator.webdriver === true fails the DOM check', () => {
  expect(scoreAgainst(BrowserDom, 'browser-dom-environment', [realChrome], realChrome)).toEqual([]);

  const automated = clone(realChrome);
  automated.data.https.window.navigator.webdriver._$value = true;
  const flags = scoreAgainst(BrowserDom, 'browser-dom-environment', [realChrome], automated);
  expect(flags.map(x => [x.checkId, x.checkSignature, x.invalidCheckSignature])).toEqual([
    [
      'window.navigator.webdriver:BooleanCheck',
      'window.navigator.webdriver:BooleanCheck:value=false',
      'window.navigator.webdriver:BooleanCheck:value=true',
    ],
  ]);
});

test('a window property the reference does not have is flagged once', () => {
  const tested = clone(realChrome);
  tested.data.https.window.cdc_adoQpoasnfa76pfcZLmcfl = {
    _$type: 'object',
    _$protos: ['Object.prototype'],
    Array: { _$type: 'function', _$function: 'function Array() { [native code] }' },
  };
  const flags = scoreAgainst(BrowserDom, 'browser-dom-environment', [realChrome], tested);
  const extras = flags.filter(x => x.checkName === extraCheckName);
  // the object, not each property inside it
  expect(extras.map(x => x.checkId)).toEqual(['window.cdc_adoQpoasnfa76pfcZLmcfl:Extra']);
});

function withWorker(profile: any, navigator: any): any {
  const result = clone(profile);
  result.data['https-dedicated-worker'] = {
    self: {
      _$type: 'object',
      navigator: { _$type: 'object', _$protos: ['WorkerNavigator.prototype'], ...navigator },
    },
  };
  return result;
}

test('a worker is compared with the reference worker and with its own main window', () => {
  const realWithWorker = withWorker(realChrome, {
    language: { _$type: 'string', _$value: 'en-US' },
  });
  expect(
    scoreAgainst(BrowserDom, 'browser-dom-environment', [realWithWorker], realWithWorker),
  ).toEqual([]);

  // the worker reports another language than its page
  const mismatched = withWorker(realChrome, {
    language: { _$type: 'string', _$value: 'de-DE' },
  });
  const flags = scoreAgainst(BrowserDom, 'browser-dom-environment', [realWithWorker], mismatched);
  expect(flags.map(x => x.checkId).sort()).toEqual([
    'dedicatedWorker:matchesWindow:navigator.language:BooleanCheck',
    'dedicatedWorker:window.navigator.language:StringCheck',
  ]);
});

test('worker checks wait until the references have workers', () => {
  const testedWithWorker = withWorker(realChrome, {
    language: { _$type: 'string', _$value: 'de-DE' },
  });
  expect(
    scoreAgainst(BrowserDom, 'browser-dom-environment', [realChrome], testedWithWorker),
  ).toEqual([]);
});

test("another user agent's reference scopes don't count", () => {
  const language = { language: { _$type: 'string', _$value: 'en-US' } };
  const newer = { ...withWorker(realChrome, language), userAgentId: 'mac-os-15--chrome-159-0' };
  const tested = withWorker(realChrome, language);
  expect(
    scoreAgainst(BrowserDom, 'browser-dom-environment', [realChrome, newer], tested),
  ).toEqual([]);
});

test('flags on a property that has none in the reference are flagged', () => {
  const withPi = (_$flags: string): any =>
    domProfile({}, { PI: { _$type: 'number', _$value: 3.14, _$flags } });
  const score = (reference: string, tested: string): string[] =>
    scoreAgainst(BrowserDom, 'browser-dom-environment', [withPi(reference)], withPi(tested)).map(
      x => x.checkId,
    );
  expect(score('', '')).toEqual([]);
  expect(score('', 'cew')).toEqual(['window.PI:FlagsCheck']);
  expect(score('c', 'cew')).toEqual(['window.PI:FlagsCheck']);

  // saved probes may not have a property that has only its lack of flags
  const bare = domProfile({}, { bare: { _$type: 'unknown', _$flags: '' } });
  const flags = scoreAgainst(BrowserDom, 'browser-dom-environment', [realChrome], bare);
  expect(flags.filter(x => x.checkName === extraCheckName)).toEqual([]);
});

test("an event's timeStamp isn't compared by its digits", () => {
  const withEvent = (timeStamp: any): any =>
    domProfile({}, { Event: { _$type: 'object', timeStamp } });
  const reference = withEvent({ _$type: 'number', _$value: 4905.5 });
  const score = (timeStamp: any): string[] =>
    scoreAgainst(BrowserDom, 'browser-dom-environment', [reference], withEvent(timeStamp)).map(
      x => x.checkId,
    );
  expect(score({ _$type: 'number', _$value: 4735.200000000186 })).toEqual([]);
  expect(score({ _$type: 'number', _$value: 4735 })).toEqual([]);
  expect(score({ _$type: 'string', _$value: '4735' })).toEqual([
    'window.Event.timeStamp:TypeCheck',
  ]);
});

test('probes saved with the digits of a timeStamp are skipped', () => {
  const plugin = new BrowserDom(Path.resolve(__dirname, '../plugins/browser-dom-environment'));
  const path = 'window.Event.timeStamp';
  const tested = domProfile({}, { Event: { _$type: 'object', timeStamp: { _$type: 'number', _$value: 7 } } });
  const check = new DecimalLengthCheck({ userAgentId }, { path }, 1);
  plugin.initialize([clone(tested)]);
  plugin.probeBuckets[0].probes.push(Probe.create(check, plugin.id));
  expect(plugin.runIndividual(clone(tested))).toEqual([]);
});

test('userAgentData values are compared', () => {
  const withData = (platform: string, mobile: boolean): any =>
    domProfile({
      userAgent: { _$type: 'string', _$value: `Chrome on ${platform}` },
      userAgentData: {
        _$type: 'object',
        platform: { _$type: 'string', _$value: platform },
        mobile: { _$type: 'boolean', _$value: mobile },
      },
    });
  const reference = withData('macOS', false);
  expect(scoreAgainst(BrowserDom, 'browser-dom-environment', [reference], reference)).toEqual([]);
  expect(
    scoreAgainst(BrowserDom, 'browser-dom-environment', [reference], withData('Windows', true))
      .map(x => x.checkId)
      .sort(),
  ).toEqual([
    'window.navigator.userAgentData.mobile:BooleanCheck',
    'window.navigator.userAgentData.platform:StringCheck',
  ]);

  // probes saved earlier expect the type
  const ids = new CheckGenerator(clone(reference)).checks.map(x => x.signature);
  expect(ids).toContain('window.navigator.userAgentData.platform:TypeCheck:string');
  expect(ids).toContain('window.navigator.userAgentData.mobile:TypeCheck:boolean');
});
