import { Http2Session } from 'http2';
import { IBoundLog } from '@stag-org/commons/interfaces/ILog';
import { IEventSubscriber } from '@stag-org/commons/interfaces/IRegisteredEventListener';
export default class Http2SessionBinding {
    readonly clientSession: Http2Session | undefined;
    readonly serverSession: Http2Session;
    readonly events: IEventSubscriber;
    private logger;
    constructor(clientSession: Http2Session | undefined, serverSession: Http2Session, events: IEventSubscriber, logger: IBoundLog, logData: any);
    private bind;
    private pingServer;
    private onServerClose;
    private onServerError;
    private onServerGoaway;
}
