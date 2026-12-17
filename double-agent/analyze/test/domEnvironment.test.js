"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const browser_dom_environment_1 = require("../plugins/browser-dom-environment");
const Plugin_1 = require("../lib/Plugin");
const testPlugins_1 = require("./testPlugins");
const userAgentId = 'mac-os-15--chrome-158-0';
function domProfile(navigator, windowExtras = {}) {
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
    expect((0, testPlugins_1.scoreAgainst)(browser_dom_environment_1.default, 'browser-dom-environment', [realChrome], realChrome)).toEqual([]);
    const automated = (0, testPlugins_1.clone)(realChrome);
    automated.data.https.window.navigator.webdriver._$value = true;
    const flags = (0, testPlugins_1.scoreAgainst)(browser_dom_environment_1.default, 'browser-dom-environment', [realChrome], automated);
    expect(flags.map(x => [x.checkId, x.checkSignature, x.invalidCheckSignature])).toEqual([
        [
            'window.navigator.webdriver:BooleanCheck',
            'window.navigator.webdriver:BooleanCheck:value=false',
            'window.navigator.webdriver:BooleanCheck:value=true',
        ],
    ]);
});
test('a window property the reference does not have is flagged once', () => {
    const tested = (0, testPlugins_1.clone)(realChrome);
    tested.data.https.window.cdc_adoQpoasnfa76pfcZLmcfl = {
        _$type: 'object',
        _$protos: ['Object.prototype'],
        Array: { _$type: 'function', _$function: 'function Array() { [native code] }' },
    };
    const flags = (0, testPlugins_1.scoreAgainst)(browser_dom_environment_1.default, 'browser-dom-environment', [realChrome], tested);
    const extras = flags.filter(x => x.checkName === Plugin_1.extraCheckName);
    // the object, not each property inside it
    expect(extras.map(x => x.checkId)).toEqual(['window.cdc_adoQpoasnfa76pfcZLmcfl:Extra']);
});
//# sourceMappingURL=domEnvironment.test.js.map