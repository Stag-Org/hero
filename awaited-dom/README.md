# @stag-org/awaited-dom

AwaitedDOM: the W3C DOM as TypeScript classes whose properties and methods return promises. Hero's
client builds `hero.document`, `querySelector` results and the other DOM objects a script awaits
from these classes, and records each access as a `js-path` that Core runs in the page.

## Where it comes from

This is the upstream `@ulixee/awaited-dom` 1.4.2 (MIT, see `LICENSE.md`), last published in
February 2023. The fork doesn't install `@ulixee/*` packages (#128), so the package lives here
(#130).

`base/` and `impl/` are the TypeScript that the upstream generator,
[noderdom](https://github.com/ulixee/noderdom), wrote to `files/2-finalized/awaited-dom/` (commit
f8911e3, 2023-06-01). Compiled, they match the published 1.4.2 JavaScript apart from what the newer
TypeScript emits differently. `docs.json` is the same file as in 1.4.2 (the docs generator in
`docs/scripts/generateAwaitedDOM.ts` reads it).

Changes from the generated source:

- `@ulixee/js-path` imports are `@stag-org/js-path`.
- `base/StateMachine.ts`: one cast, because TypeScript 4.8 and later no longer treat an
  unconstrained type parameter as an object.
- `base/ValueOrNode.ts` (new) and the `content`, `rows`, `sizes` and `host` getters in
  `impl/super-klasses/` (#205). The super classes mix in every element type, and `ClassMixer` lets
  the last mixin win, so a name that is an object on one type and a value on another (`content` is
  a string on `<meta>`, a fragment on `<template>`) resolved by whichever type sorted last. These
  getters keep the object for chained calls and resolve to what the page returns, using
  `AwaitedHandler.getValueOrNodePointer` and an optional known pointer in
  `NodeFactory.createInstanceWithNodePointer`.

The generated files are not linted. To regenerate them, run noderdom's `build:awaited-dom` and copy
its `files/2-finalized/awaited-dom/` over `base/`, `impl/` and `docs.json`, then reapply the changes
above.

## Build

It compiles as its own TypeScript project (`tsconfig.json`, referenced from the root one), with the
strict settings noderdom used. The client adds members to these interfaces (`$isVisible`, `$click`
and so on, in `client/lib/DomExtender.ts`); compiled in the same program, the classes here would be
checked against those additions. `js-path` is a project of its own for the same reason: this one
imports its types.
