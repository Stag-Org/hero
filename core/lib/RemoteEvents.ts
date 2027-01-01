import ISessionMeta from '@stag-org/hero-interfaces/ISessionMeta';
import ICoreEventPayload from '@stag-org/hero-interfaces/ICoreListenerPayload';
import Session from './Session';
import { IRemoteEventListener } from '../interfaces/IRemoteEventListener';
import RemoteEventTarget from './RemoteEventTarget';

export default class RemoteEvents {
  private remoteTargets = new Map<IRemoteEventListener, RemoteEventTarget>();

  constructor(
    private session: Session,
    readonly onCoreEvent: (event: ICoreEventPayload) => void,
  ) {
    this.close = this.close.bind(this);
    session.once('closing', this.close);
  }

  public close(): void {
    this.session.off('closing', this.close);
    // release the session; nothing reads it after close
    this.session = null as unknown as Session;
    for (const target of this.remoteTargets.values()) {
      target.close();
    }
    this.remoteTargets.clear();
  }

  /**
   * Returns undefined when meta names a frame that is gone (closed tab or frame).
   */
  public getEventTarget(meta: ISessionMeta): RemoteEventTarget | undefined {
    const session = this.session;
    let target: IRemoteEventListener = session;

    const tab = meta.tabId !== undefined ? session.getTab(meta.tabId) : undefined;
    if (meta.tabId !== undefined && (!tab || tab.isClosing)) return undefined;
    if (tab) target = tab;

    if (meta.frameId) {
      const frame = tab?.getFrameEnvironment(meta.frameId);
      if (!frame) return undefined;
      target = frame;
    }

    if (!this.remoteTargets.has(target)) {
      this.remoteTargets.set(
        target,
        new RemoteEventTarget(this.session, target, meta, this.onCoreEvent),
      );
    }
    return this.remoteTargets.get(target);
  }
}
