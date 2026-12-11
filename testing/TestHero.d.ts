import DefaultHero, { ConnectionToHeroCore, IHeroCreateOptions } from '@stag-org/hero';
export default class TestHero extends DefaultHero {
    constructor(createOptions?: IHeroCreateOptions);
    static getDirectConnectionToCore(): ConnectionToHeroCore;
}
