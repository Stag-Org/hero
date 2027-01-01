# Interactions

Use `frame.interact()` or `page.interact()` to send mouse and keyboard input. Each argument is an array of steps. Each step specifies one `command` and its parameters.

```js
await page.interact([
  { command: 'click', mousePosition: [250, 356] },
  { command: 'type', keyboardCommands: [{ string: 'hello world' }] },
]);
```

## The Six Mouse Commands

- scroll [`MousePosition`](#mouseposition) Scroll page to the desired position.
- move [`MousePosition`](#mouseposition) Move cursor to the desired position.
- click [`MousePosition`](#mouseposition) Press and release the mouse button as a single click.
- clickDown [`MousePosition`](#mouseposition) Press the mouse button.
- clickUp [`MousePosition`](#mouseposition) Release the mouse button.
- doubleclick [`MousePosition`](#mouseposition) Press and release the mouse button twice in rapid succession.

[jspath]: https://github.com/Stag-Org/hero/tree/main/js-path

#### **MousePosition**:

Use `mousePosition` to specify where the interaction takes place. A click with no position uses the current pointer location.

- `[x, y]` These are pixels relative to the top-left corner of the viewport.
- [`JsPath`][jspath] A JsPath, which will be looked up and translated to coordinates.

#### **ClickVerification**: {#click-verification}

Click commands can include a click verification when a [`JsPath`][jspath] is provided as the `MousePosition`. This is the strategy used to confirm that a specific element is clicked after scrolling and moving the mouse over the target. The default verification is `elementAtPath` if none is provided.

The web has evolved to include sites where "Elements" on some sites are swapped in and out many times as the site is rendered with new data (think React, Vue, Svelte, etc).

During a normal interaction, the [`JsPath`][jspath] will be looked up at the beginning of the operation to confirm location and current visibility/clickability. Verification that the given element was actually clicked are:

- `exactElement`. This verification strategy checks that the original node is clicked. This works on most sites, but can fail on dynamic sites, or where data is updating the site (eg, a select list being updated by your type interactions).
- `elementAtPath` Default Option. This verification approach will first check `exactElement`. If the original element is no longer attached or visible, it will re-check the full path to the [`JsPath`][jspath] and click on any refreshed node.
- `none`. Do not verify clicks. This approach will scroll and click on the last known position of the element - eg, you ran [`JsPath.getComputedVisibility(jsPath)`](JsPath.md#getnodevisibilityjspath-ijspath-promiseinodevisibility) or [`JsPath.getClientRect(jsPath)`](JsPath.md#getclientrectjspath-ijspath-includenodevisibility-boolean-promiseiexecjspathresultielementrect). If the position hasn't been previously looked up, it will be looked up once during the interact command. The position of the element will be used to scroll, move the mouse and click.

Verification strategies can be provided to click/doubleclick commands with a [`JsPath`][jspath] as the `MousePosition`. If you don't provide a verification strategy, `elementAtPath` will be used by default.

```js
await page.interact([{
  command: 'click',
  mousePosition: ['document', ['querySelector', 'a.more-information']],
  verification: 'exactElement',
}]);
```

## Keyboard input

Use a `type` step with a `keyboardCommands` array. The Agent processes each entry in order.

- `{ string: 'hello' }` types text.
- `{ keyCode: KeyboardKey.Enter }` presses and releases a key.
- `{ down: KeyboardKey.ShiftLeft }` holds a key until the corresponding `up` entry releases it.
- `{ shortcut: 'selectAll' }` runs a named shortcut.

```js
const { KeyboardKey } = await import('@stag-org/unblocked-specification/agent/interact/IKeyboardLayoutUS');

await page.interact([{
  command: 'type',
  keyboardCommands: [
    { string: 'hello' },
    { down: KeyboardKey.ShiftLeft },
    { keyCode: KeyboardKey.Enter },
    { up: KeyboardKey.ShiftLeft },
  ],
}]);
```

## Playback order

The default player runs groups in argument order and awaits each step in array order. The Agent may scroll to bring a target into view before a mouse step.

This example moves to the start of a drag, holds the button down, moves to the destination, and releases the button. The two groups run in sequence.

```js
await page.interact(
  [{ command: 'move', mousePosition: [55, 42] }, { command: 'clickDown' }],
  [{ command: 'move', mousePosition: [85, 42] }, { command: 'clickUp' }],
);
```

For an explicit pause, insert a step such as `{ command: 'waitForMillis', delayMillis: 250 }` where the delay belongs.
