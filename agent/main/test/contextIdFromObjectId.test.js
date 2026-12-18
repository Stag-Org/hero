"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const contextIdFromObjectId_1 = require("../lib/contextIdFromObjectId");
describe('contextIdFromObjectId (#38)', () => {
    it('reads the execution context id from a Chrome remote object id', () => {
        // seen on Chrome 158: <isolate>.<contextId>.<object number>
        expect((0, contextIdFromObjectId_1.default)('718992606693744858.2.1')).toBe(2);
        expect((0, contextIdFromObjectId_1.default)('-4396139238185412011.13.27')).toBe(13);
    });
    it('throws a named error for any other shape', () => {
        for (const bad of [
            '',
            '2',
            '1.2',
            '1.2.3.4',
            '{"injectedScriptId":2,"id":1}',
            'a.2.1',
            '1.2.x',
            undefined,
        ]) {
            expect(() => (0, contextIdFromObjectId_1.default)(bad)).toThrow(contextIdFromObjectId_1.UnexpectedObjectIdError);
        }
    });
});
//# sourceMappingURL=contextIdFromObjectId.test.js.map