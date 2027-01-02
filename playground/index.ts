import '@stag-org/commons/lib/SourceMapSupport';
import DefaultHero, {
  ConnectionToHeroCore,
  IHeroCreateOptions,
  HeroReplay as ClientReplay,
  IHeroReplayCreateOptions,
} from '@stag-org/hero';
import Core from '@stag-org/hero-core';
import TransportBridge from '@stag-org/net/lib/TransportBridge';

export * from '@stag-org/hero';
export { Core };

let current: Core | undefined;
const users = new WeakMap<Core, number>();
function initCore(): Core {
  if (current) return current;
  const core = new Core();
  current = core;
  core.on('browser-has-no-open-windows', ({ browser }) => browser.close());
  core.once('close', () => {
    if (current === core) current = undefined;
  });
  core.once('all-browsers-closed', () => core.close());
  return core;
}

export default class Hero extends DefaultHero {
  private readonly playgroundCore: Core;
  private readonly bridgeConnection: ConnectionToHeroCore;
  private closingPlayground?: Promise<void>;

  constructor(createOptions: IHeroCreateOptions = {}) {
    const transportBridge = new TransportBridge();
    const connectionToCore = new ConnectionToHeroCore(transportBridge.transportToCore);
    // the bridge connects this script to the Core it started, in this process
    const core = initCore();
    core.addConnection(transportBridge.transportToClient, { trusted: true });
    super({ ...createOptions, connectionToCore });
    this.bridgeConnection = connectionToCore;
    this.playgroundCore = core;
    users.set(core, (users.get(core) ?? 0) + 1);
  }

  public override close(): Promise<void> {
    this.closingPlayground ??= super
      .close()
      .finally(() => this.bridgeConnection.disconnect())
      .finally(async () => {
        const core = this.playgroundCore;
        const remaining = (users.get(core) ?? 1) - 1;
        users.set(core, remaining);
        if (!remaining) {
          if (current === core) current = undefined;
          await core.close();
        }
      });
    return this.closingPlayground;
  }
}

export class HeroReplay extends ClientReplay {
  constructor(options: IHeroReplayCreateOptions) {
    // Explicit connections and existing clients keep their own lifecycle.
    super(
      'hero' in options || ('connectionToCore' in options && options.connectionToCore)
        ? options
        : { hero: new Hero({ ...options } as IHeroCreateOptions) },
    );
  }
}
