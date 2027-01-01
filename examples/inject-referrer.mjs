import HeroCore from '@stag-org/hero-core';
import Hero from '@stag-org/hero';
import { TransportBridge } from '@stag-org/net';
import { ConnectionToHeroCore } from '@stag-org/hero';

async function start() {
  await HeroCore.start();
}

async function exec() {
  const bridge = new TransportBridge();
  const connection = new ConnectionToHeroCore(bridge.transportToCore);
  try {
    HeroCore.addConnection(bridge.transportToClient);

    const hero = new Hero({ connectionToCore: connection, showChrome: true });
    try {
      await hero.goto('https://whatsmyreferer.com/', {
        referrer: 'http://www.this-is-a-fake-referer.com',
      });
      await hero.waitForPaintingStable();
      console.log('\n-- PRINTING location.href ---------');
      console.log(await hero.url);
      const outerHtml = await hero.document.documentElement.outerHTML;
      console.log(outerHtml);
    } finally {
      await hero.close();
    }
  } finally {
    await connection.disconnect();
  }
}

start()
  .then(exec)
  .finally(() => HeroCore.shutdown())
  .catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
