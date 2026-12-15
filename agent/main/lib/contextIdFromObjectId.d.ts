export declare class UnexpectedObjectIdError extends Error {
    readonly objectId: string;
    constructor(objectId: string);
}
export default function contextIdFromObjectId(objectId: string): number;
