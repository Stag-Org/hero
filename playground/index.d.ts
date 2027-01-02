import '@stag-org/commons/lib/SourceMapSupport';
import DefaultHero, { IHeroCreateOptions, HeroReplay as ClientReplay, IHeroReplayCreateOptions } from '@stag-org/hero';
import Core from '@stag-org/hero-core';
export * from '@stag-org/hero';
export { Core };
export default class Hero extends DefaultHero {
    private readonly playgroundCore;
    private readonly bridgeConnection;
    private closingPlayground?;
    constructor(createOptions?: IHeroCreateOptions);
    close(): Promise<void>;
}
export declare class HeroReplay extends ClientReplay {
    constructor(options: IHeroReplayCreateOptions);
}
