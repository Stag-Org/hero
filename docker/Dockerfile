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

FROM ubuntu:24.04 AS base
ARG NODE_VERSION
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

RUN useradd --create-home --shell /bin/bash hero
ENV ULX_DISPLAY_MODE=virtual
# Docker's default seccomp profile blocks the namespaces Chrome's sandbox needs, so Chrome runs
# without it and the container is the boundary. To keep Chrome's sandbox, run the container with a
# seccomp profile that allows user namespaces and set ULX_NO_CHROME_SANDBOX=false.
ENV ULX_NO_CHROME_SANDBOX=true

FROM base AS app
# displayMode needs a Hero release after 2.0.0-alpha.36
ARG HERO_VERSION=latest
WORKDIR /home/hero/app
COPY docker/example.js ./
RUN --mount=type=secret,id=npmrc,target=/home/hero/.npmrc,uid=1000 \
  chown -R hero:hero /home/hero/app \
  && su hero -c "cd /home/hero/app && npm init -y >/dev/null && npm install @stag-org/hero@${HERO_VERSION} @stag-org/hero-core@${HERO_VERSION} @stag-org/net@${HERO_VERSION}"
# anything else Chrome's own package lists (Debian/Ubuntu)
RUN script="$(su hero -c 'cd /home/hero/app && npx install-browser-deps')" && sh "$script" \
  && rm -rf /var/lib/apt/lists/*

USER hero
CMD ["node", "example.js"]
