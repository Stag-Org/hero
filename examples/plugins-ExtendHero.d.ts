import Hero from '@stag-org/hero';
import { ClientPlugin } from '@stag-org/hero-plugin-utils';
declare module '@stag-org/hero/lib/extendables' {
    interface Hero {
        revealAnswers(selector?: string): Promise<any>;
    }
}
export default class HeroExtensionPlugin extends ClientPlugin {
    static readonly id = "hero-extension-plugin";
    onHero(hero: Hero): void;
}
