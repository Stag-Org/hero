import Hero from '@stag-org/hero';
import { ClientPlugin } from '@stag-org/hero-plugin-utils';

// NOTE: Ulixee Hero ran this against a Ulixee Cloud. This fork has no Cloud (see docs/futures/cloud.md):
// start examples/server.ts and pass its address and token to Hero as connectionToCore, or import
// Hero from @stag-org/hero-playground to run Core in this process.

declare module '@stag-org/hero/lib/extendables' {
  interface Hero {
    revealAnswers(selector?: string): Promise<any>;
  }
}
export default class HeroExtensionPlugin extends ClientPlugin {
  static override readonly id = 'hero-extension-plugin';

  onHero(hero: Hero) {
    // define your own hero function,
    // which internally can make use of the actual `Hero` instance,
    // by including it in your own clojure-as-a-method!
    hero.revealAnswers = async (selector?: string) =>
      await hero.querySelectorAll(selector ?? 'li.question').$map(link => link.$click());
  }
}

(async function main() {
  const hero = new Hero();
  hero.use(HeroExtensionPlugin);

  await hero.goto('https://cdpn.io/alexs/fullpage/AJGEWY');
  await hero.activeTab.waitForPaintingStable();

  // you now have the ability to use your own custom function :)
  await hero.revealAnswers();

  await hero.close();
})();
