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
