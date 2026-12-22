"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.UnexpectedObjectIdError = void 0;
exports.default = contextIdFromObjectId;
/**
 * Chrome's remote object ids have the shape `<isolate id>.<execution context id>.<object number>`, for example
 * `718992606693744858.2.1`. The middle number is the id of the execution context the object lives in.
 *
 * Hero uses this to learn a frame's main-world context id from any object in that world, so it never has to switch
 * the Runtime domain on to receive `Runtime.executionContextCreated` events (a page can notice Runtime.enable, #38).
 */
const objectIdPattern = /^-?\d+\.(-?\d+)\.-?\d+$/;
class UnexpectedObjectIdError extends Error {
    constructor(objectId) {
        super(`Unexpected Chrome remote object id "${objectId}". Expected <isolate>.<contextId>.<number>; ` +
            'Chrome may have changed the format, so execution context ids cannot be found.');
        this.objectId = objectId;
        this.name = 'UnexpectedObjectIdError';
    }
}
exports.UnexpectedObjectIdError = UnexpectedObjectIdError;
function contextIdFromObjectId(objectId) {
    const match = typeof objectId === 'string' ? objectId.match(objectIdPattern) : null;
    if (!match)
        throw new UnexpectedObjectIdError(objectId);
    const contextId = Number(match[1]);
    if (!Number.isSafeInteger(contextId))
        throw new UnexpectedObjectIdError(objectId);
    return contextId;
}
//# sourceMappingURL=contextIdFromObjectId.js.map