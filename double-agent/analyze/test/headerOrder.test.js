"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const SharedCheckGenerator_1 = require("../lib/headers/SharedCheckGenerator");
// Cross-site images over HTTP/2 as Chrome 158 sends them: a CSS background image has no sec-fetch-storage-access
const image = [':method', 'accept', 'sec-fetch-dest', 'sec-fetch-storage-access', 'referer', 'priority'];
const cssBackground = [':method', 'accept', 'sec-fetch-dest', 'referer', 'priority'];
test('the order index of a group of requests does not depend on which request arrived first', () => {
    const imageFirst = (0, SharedCheckGenerator_1.extractOrderIndexMapFromArrays)([image, image, cssBackground]);
    const cssFirst = (0, SharedCheckGenerator_1.extractOrderIndexMapFromArrays)([cssBackground, image, image]);
    // toEqual compares the lists in order: the check signature joins them, so their order counts too
    expect(cssFirst).toEqual(imageFirst);
    expect(imageFirst['sec-fetch-storage-access']).toEqual([
        [':method', 'accept', 'sec-fetch-dest'],
        ['referer', 'priority'],
    ]);
});
//# sourceMappingURL=headerOrder.test.js.map