import '@stag-org/commons/lib/SourceMapSupport';
import DefaultHero, { IHeroCreateOptions } from '@stag-org/hero';
import Core from '@stag-org/hero-core';
export * from '@stag-org/hero';
export { Core };
export default class Hero extends DefaultHero {
    constructor(createOptions?: IHeroCreateOptions);
}
