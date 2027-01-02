Install `@stag-org/hero-playground` and `@stag-org/execute-js-plugin` together. Run this CommonJS example with Node.

```js
const Hero = require('@stag-org/hero-playground');
const plugin = require('@stag-org/execute-js-plugin');

Hero.Core.use(plugin.CorePlugin);

async function run() {
  const hero = new Hero();
  try {
    hero.use(plugin);
    await hero.sessionId;
    const title = await hero.executeJs(() => {
      document.title = 'Plugin example';
      return document.title;
    });
    console.log(title);
  } finally {
    await hero.close();
  }
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
```

Pass a function to `executeJs` when supplying arguments. A string is a complete expression. Passing extra arguments with a string rejects the call with a `TypeError`, including when the first parameter is an options object.

Callback arguments must survive a JSON round trip unchanged. Use plain objects, dense arrays, strings, booleans, finite numbers and `null`. Omit trailing optional arguments to use their defaults. Explicit `undefined`, `NaN`, infinities, negative zero, bigints and cyclic data reject the call with a `TypeError` before it is sent.

`executeJs` runs in Hero's isolated world unless you pass `{ world: 'main' }` as the first argument, or create Hero with `defaultJsWorld: 'main'`. The isolated world shares the DOM with the page but not its JavaScript globals. See [JavaScript Worlds](https://github.com/Stag-Org/hero/blob/main/docs/advanced-client/frame-environment.md#js-worlds).
