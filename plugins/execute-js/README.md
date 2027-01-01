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

Pass a function to `executeJs` when supplying arguments. A string is a complete expression. Passing extra arguments with a string rejects the call with a `TypeError`, including when the first parameter is an options object.

Callback arguments must survive a JSON round trip unchanged. Use plain objects, dense arrays, strings, booleans, finite numbers and `null`. Omit trailing optional arguments to use their defaults. Explicit `undefined`, `NaN`, infinities, negative zero, bigints and cyclic data reject the call with a `TypeError` before it is sent.

`executeJs` runs in Hero's isolated world unless you pass `{ world: 'main' }` as the first argument, or create Hero with `defaultJsWorld: 'main'`. The isolated world shares the DOM with the page but not its JavaScript globals. See [JavaScript Worlds](https://github.com/Stag-Org/hero/blob/main/docs/advanced-client/frame-environment.md#js-worlds).
