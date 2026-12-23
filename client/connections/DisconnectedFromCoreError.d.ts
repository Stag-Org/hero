import DisconnectedError from '@stag-org/net/errors/DisconnectedError';
export default class DisconnectedFromCoreError extends DisconnectedError {
    readonly coreHost: string | undefined;
    code: string;
    constructor(coreHost: string | undefined);
}
