import Hero from '@stag-org/hero';
import { ClientPlugin } from '@stag-org/hero-plugin-utils';

// NOTE: start a Hero Core on this machine first (`pnpm exec hero-core start`, from
// @stag-org/hero-core): new Hero() then finds it with no options. Or import Hero from
// @stag-org/hero-playground to run Core in this process.

export default class ClientHelloPlugin extends ClientPlugin {
  static override readonly id = 'client-hello-plugin';

  async onHero(hero, sendToCore) {
    console.log('Hello Hero %s', await hero.sessionId);
  }
}

(async function main() {
  const hero = new Hero();
  hero.use(ClientHelloPlugin);

  await hero.goto('https://ulixee.org');
  await hero.activeTab.waitForPaintingStable();
  await hero.close();
})();
