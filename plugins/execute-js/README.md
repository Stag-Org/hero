```
import HeroCore from '@stag-org/hero-core';
import Hero from '@stag-org/hero';
import ExecuteJsPlugin from '@stag-org/execute-js-plugin';

HeroCore.use(ExecuteJsPlugin);

(function run() {
    const hero = new Hero();
    hero.use(ExecuteJsPlugin);
    await hero.goto('https://news.ycombinator.com');
    const title = await hero.executeJs(() => {
         return window.document.title;
    });
    // page-defined globals and functions need the page's main world, which the website can observe
    const appState = await hero.executeJs({ world: 'main' }, () => {
         return window.__APP_STATE__;
    });
})();
```

`executeJs` runs in Hero's isolated world unless you pass `{ world: 'main' }` as the first argument, or create Hero with `defaultJsWorld: 'main'`. The isolated world shares the DOM with the page but not its JavaScript globals. See [JavaScript Worlds](https://github.com/Stag-Org/hero/blob/main/docs/advanced-client/frame-environment.md#js-worlds).
