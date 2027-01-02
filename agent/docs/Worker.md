# Worker

A worker can be a Web Worker, Service Worker or Shared Worker.

## Instances

Workers that are attached to a page will be automatically created.

## Properties

- devtoolsSession [`DevtoolsSession`](./DevtoolsSession.md) A Devtools Session tied to this method.

## Methods

### evaluate<T>(expression, isInitializationScript): Promise<T>

Evaluate a Javascript expression/script in this Worker environment.

#### **Arguments**:

- expression `string`. A Javascript expression to evaluate. Multiple lines need to be wrapped in a containing, self-calling function.
- isInitializationScript `boolean`. Keep the default `false` to wait for worker readiness and promise resolution. Initialization scripts run before the worker resumes and cannot await promises.

## Hooks

- onNewWorker(worker) - called before Worker is resumed
