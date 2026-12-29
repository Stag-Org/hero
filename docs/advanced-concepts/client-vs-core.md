# Client vs. Core

Hero's architecture is split into two processes: a Client and a Core. The Client is what your script interacts with; Core is what does most of the heavy lifting. WebSockets is the default mechanism for communicating between these two processes. Most users have no need to know anything about Core since Hero simpliy works out of the box.

However, this division of process allows for some interesting advanced configurations. For example, you can run a single lightweight Client on one lightweight machine with multiple Cores running on separate heavier-duty machines.

## Setting Up a Server Process for Core

The `@stag-org/hero-core` package contains all the logic for running Core, but it has no network connectivity. `CoreServer`, also exported by `@stag-org/hero-core`, serves it over WebSockets with a shared token (see [Running Core for More Than One Client](./multiple-clients.md)). To run it with Chrome in a container, use the [Docker Service](./docker-service.md). The hosted Cloud service from before the fork isn't supported; [Cloud](../futures/cloud.md) discusses what may replace it.

Various other strategies are listed [here](./deployment.md).
