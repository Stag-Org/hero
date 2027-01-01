import ISessionMeta from '@stag-org/hero-interfaces/ISessionMeta';
import ICoreEventPayload from '@stag-org/hero-interfaces/ICoreListenerPayload';
import Session from './Session';
import RemoteEventTarget from './RemoteEventTarget';
export default class RemoteEvents {
    private session;
    readonly onCoreEvent: (event: ICoreEventPayload) => void;
    private remoteTargets;
    constructor(session: Session, onCoreEvent: (event: ICoreEventPayload) => void);
    close(): void;
    /**
     * Returns undefined when meta names a frame that is gone (closed tab or frame).
     */
    getEventTarget(meta: ISessionMeta): RemoteEventTarget | undefined;
}
