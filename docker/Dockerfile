# Hero on Linux with a virtual display (displayMode "virtual"): headed Chrome on an Xvfb display that
# Hero starts and stops itself. See docker/README.md.
#
#   docker build -f docker/Dockerfile --secret id=npmrc,src=$HOME/.npmrc -t hero .
#   docker run --rm hero
#
# The .npmrc needs a GitHub token that can read Stag-Org's packages:
#   @stag-org:registry=https://npm.pkg.github.com
#   //npm.pkg.github.com/:_authToken=<token>
# Installing @stag-org/chrome-<version> downloads Chrome with the same token.

ARG NODE_VERSION=26.15.0
# keep in step with "packageManager" in package.json
ARG PNPM_VERSION=12.29.0

FROM ubuntu:24.04 AS base
ARG NODE_VERSION
ARG PNPM_VERSION
ARG TARGETARCH
ENV DEBIAN_FRONTEND=noninteractive

# Xvfb, fonts, and the libraries Chrome needs to run headed
RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    ca-certificates curl xz-utils libatomic1 xvfb xauth \
    fonts-liberation fonts-noto-color-emoji fonts-noto-cjk \
    libasound2t64 libatk-bridge2.0-0t64 libatk1.0-0t64 libatspi2.0-0t64 libcairo2 libcups2t64 \
    libdbus-1-3 libdrm2 libgbm1 libglib2.0-0t64 libgtk-3-0t64 libnspr4 libnss3 libpango-1.0-0 \
    libvulkan1 libx11-6 libx11-xcb1 libxcb1 libxcomposite1 libxdamage1 libxext6 libxfixes3 \
    libxkbcommon0 libxrandr2 libxshmfence1 \
  && rm -rf /var/lib/apt/lists/*

# Node.js from nodejs.org
RUN arch="$([ "$TARGETARCH" = arm64 ] && echo arm64 || echo x64)" \
  && curl -fsSL "https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-linux-${arch}.tar.xz" \
    | tar -xJ -C /usr/local --strip-components=1 \
  && node --version

# pnpm from its GitHub release (Node 26 doesn't ship corepack)
RUN arch="$([ "$TARGETARCH" = arm64 ] && echo arm64 || echo x64)" \
  && mkdir -p /usr/local/lib/pnpm \
  && curl -fsSL "https://github.com/pnpm/pnpm/releases/download/v${PNPM_VERSION}/pnpm-linux-${arch}.tar.gz" \
    | tar -xz -C /usr/local/lib/pnpm \
  && ln -s /usr/local/lib/pnpm/pnpm /usr/local/bin/pnpm \
  && pnpm --version

# uid 1001: the ubuntu image already has a user "ubuntu" with uid 1000. The secret mount below names it too.
RUN useradd --create-home --shell /bin/bash --uid 1001 hero
ENV ULX_DISPLAY_MODE=virtual
# Docker's default seccomp profile blocks the namespaces Chrome's sandbox needs, so Chrome runs
# without it and the container is the boundary. To keep Chrome's sandbox, run the container with a
# seccomp profile that allows user namespaces and set ULX_NO_CHROME_SANDBOX=false.
ENV ULX_NO_CHROME_SANDBOX=true

FROM base AS app
# displayMode needs 2.0.0-alpha.37 or newer
ARG HERO_VERSION=latest
WORKDIR /home/hero/app
COPY docker/example.js ./
COPY docker/install-hero.sh /usr/local/bin/install-hero
RUN --mount=type=secret,id=npmrc,target=/home/hero/.npmrc,uid=1001 \
  chown -R hero:hero /home/hero/app \
  && su hero -c "cd /home/hero/app && install-hero ${HERO_VERSION}"
# anything else Chrome's own package lists (Debian/Ubuntu)
# (straight from node_modules/.bin: pnpm exec would check the dependencies against the registry, which
# needs the token). It prints the path of a script to run as root.
RUN script="$(su hero -c 'cd /home/hero/app && node_modules/.bin/install-browser-deps')" \
  && test -n "$script" && sh "$script" \
  && rm -rf /var/lib/apt/lists/*

USER hero
CMD ["node", "example.js"]
