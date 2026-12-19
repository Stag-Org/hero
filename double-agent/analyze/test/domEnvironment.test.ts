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
