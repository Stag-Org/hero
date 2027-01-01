export declare class UnexpectedObjectIdError extends Error {
    readonly objectId: string | undefined;
    constructor(objectId: string | undefined);
}
export default function contextIdFromObjectId(objectId: string | undefined): number;
