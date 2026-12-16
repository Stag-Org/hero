import Hero from '@stag-org/hero';
import { ClientPlugin } from '@stag-org/hero-plugin-utils';

// NOTE: Ulixee Hero ran this against a Ulixee Cloud. This fork has no Cloud (see docs/futures/cloud.md):
// start examples/server.ts and pass its address and token to Hero as connectionToCore, or import
// Hero from @stag-org/hero-playground to run Core in this process.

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
