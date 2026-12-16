import Core from '@stag-org/hero-core';
import Hero from '@stag-org/hero';
import ExecuteJsPlugin from '@stag-org/execute-js-plugin';

Core.use(ExecuteJsPlugin);

// NOTE: Ulixee Hero ran this with a Ulixee Cloud in the same process. This fork has no Cloud (see
// docs/futures/cloud.md): ./server starts a CoreServer, so pass its address and token to Hero as
// connectionToCore.
import './server';

(async function main() {
  const hero = new Hero();
  hero.use(ExecuteJsPlugin);

  await hero.goto('https://ulixee.org');
  await hero.activeTab.waitForPaintingStable();
  const divs = await hero.executeJs(() => {
    // @ts-ignore
    return window.document.querySelectorAll('div').length;
  });
  console.log('Divs on https://ulixee.org?', divs);
  await hero.close();
})();
