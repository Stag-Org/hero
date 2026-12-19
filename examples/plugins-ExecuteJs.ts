import Core from '@stag-org/hero-core';
import Hero from '@stag-org/hero-playground';
import ExecuteJsPlugin from '@stag-org/execute-js-plugin';

Core.use(ExecuteJsPlugin);

// NOTE: the plugin has to run in Core too, so this example runs Core in the same process with
// @stag-org/hero-playground.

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
