"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const removeBrowserstackIndicators_1 = require("../lib/removeBrowserstackIndicators");
// browser-profile-data's dom-bridges/path-patterns/browserstack-indicators.json
const indicators = {
    added: ['window.BrowserStackOnly'],
    removed: [
        'window.chrome.runtime',
        'window.HTMLAnchorElement.prototype.hrefTranslate',
        'window.GPU.prototype.requestAdapter',
    ],
    changed: ['window.GPU.prototype.requestAdapter'],
    changedOrder: [],
    extraAdded: [],
    extraChanged: [],
};
test('keeps what only BrowserStack lacks or changes out of the polyfill (#174)', () => {
    const polyfill = {
        add: [
            { path: 'window', propertyName: 'BrowserStackOnly', prevProperty: 'x', property: {} },
            { path: 'window', propertyName: 'BarcodeDetector', prevProperty: 'x', property: {} },
        ],
        remove: [
            { path: 'window.HTMLAnchorElement.prototype', propertyName: 'hrefTranslate' },
            { path: 'window.chrome', propertyName: 'runtime' },
            { path: 'window.chrome', propertyName: 'runtimeId' },
            { path: 'window.Notification.prototype', propertyName: 'image' },
        ],
        modify: [
            { path: 'window.GPU.prototype.requestAdapter', propertyName: '_$invocation', property: 'x' },
            { path: 'window.GPU.prototype', propertyName: 'getPreferredCanvasFormat', property: 'x' },
        ],
        reorder: [],
    };
    (0, removeBrowserstackIndicators_1.default)(polyfill, indicators);
    expect(polyfill.add.map(x => x.propertyName)).toEqual(['BarcodeDetector']);
    expect(polyfill.remove.map(x => `${x.path}.${x.propertyName}`)).toEqual([
        'window.chrome.runtimeId',
        'window.Notification.prototype.image',
    ]);
    expect(polyfill.modify.map(x => x.propertyName)).toEqual(['getPreferredCanvasFormat']);
});
//# sourceMappingURL=removeBrowserstackIndicators.test.js.map