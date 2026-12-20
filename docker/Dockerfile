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

# Major versions only: the build takes the newest release of each
ARG NODE_MAJOR=26
# keep in step with "devEngines" in package.json
ARG PNPM_MAJOR=12

FROM ubuntu:24.04 AS base
ARG NODE_MAJOR
ARG PNPM_MAJOR
ARG TARGETARCH
ENV DEBIAN_FRONTEND=noninteractive

# Xvfb, fonts, and the libraries Chrome needs to run headed. The fonts are the free look-alikes that stand in for
# the claimed system's fonts (#265): keep them in step with lookalikeFontPackages in
# plugins/default-browser-emulator/lib/fonts/lookalikeFonts.ts
RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    ca-certificates curl xz-utils libatomic1 xvfb xauth fontconfig \
    fonts-adf-accanthis fonts-adf-baskervald fonts-adf-gillius fonts-adf-irianis fonts-adf-romande \
    fonts-adf-tribun fonts-adf-universalis fonts-adf-verana fonts-arphic-ukai fonts-arphic-uming \
    fonts-averia-serif-gwf fonts-bebas-neue fonts-breip fonts-cabin fonts-cantarell fonts-comic-neue \
    fonts-croscore fonts-crosextra-caladea fonts-crosextra-carlito fonts-dancingscript \
    fonts-dejavu-core fonts-dejavu-extra fonts-dkg-handwriting fonts-ebgaramond fonts-fanwood \
    fonts-freefont-ttf fonts-gfs-bodoni-classic fonts-gfs-didot fonts-hack fonts-hosny-amiri \
    fonts-humor-sans fonts-inconsolata fonts-ipafont-gothic fonts-ipafont-mincho fonts-isabella \
    fonts-klaudia-berenika fonts-lato fonts-league-spartan fonts-liberation fonts-linuxlibertine \
    fonts-lobster fonts-nanum fonts-noto-cjk fonts-noto-color-emoji fonts-noto-core \
    fonts-oldstandard fonts-open-sans fonts-opensymbol fonts-paratype fonts-play fonts-prociono \
    fonts-quicksand fonts-sil-gentium fonts-stix fonts-symbola fonts-texgyre fonts-thai-tlwg \
    fonts-tomsontalks fonts-urw-base35 fonts-vlgothic fonts-wqy-microhei fonts-wqy-zenhei \
    fonts-yanone-kaffeesatz \
    libasound2t64 libatk-bridge2.0-0t64 libatk1.0-0t64 libatspi2.0-0t64 libcairo2 libcups2t64 \
    libdbus-1-3 libdrm2 libgbm1 libglib2.0-0t64 libgtk-3-0t64 libnspr4 libnss3 libpango-1.0-0 \
    libvulkan1 libx11-6 libx11-xcb1 libxcb1 libxcomposite1 libxdamage1 libxext6 libxfixes3 \
    libxkbcommon0 libxrandr2 libxshmfence1 \
  && rm -rf /var/lib/apt/lists/*

# The newest Node.js ${NODE_MAJOR} from nodejs.org, checked against its published checksum
RUN arch="$([ "$TARGETARCH" = arm64 ] && echo arm64 || echo x64)" \
  && base="https://nodejs.org/dist/latest-v${NODE_MAJOR}.x" \
  && sums="$(curl -fsSL "$base/SHASUMS256.txt")" \
  && file="$(echo "$sums" | grep -o "node-v${NODE_MAJOR}\.[0-9.]*-linux-${arch}\.tar\.xz" | head -1)" \
  && cd /tmp && curl -fsSLO "$base/$file" \
  && echo "$sums" | grep " $file\$" | sha256sum -c - \
  && tar -xJf "$file" -C /usr/local --strip-components=1 && rm "$file" \
  && node --version

# The newest pnpm ${PNPM_MAJOR} (its latest-N tag on the registry), from its GitHub release (Node 26 doesn't ship corepack)
RUN arch="$([ "$TARGETARCH" = arm64 ] && echo arm64 || echo x64)" \
  && version="$(curl -fsSL https://registry.npmjs.org/-/package/pnpm/dist-tags \
    | node -p "JSON.parse(require('fs').readFileSync(0, 'utf8'))['latest-${PNPM_MAJOR}']")" \
  && mkdir -p /usr/local/lib/pnpm \
  && curl -fsSL "https://github.com/pnpm/pnpm/releases/download/v${version}/pnpm-linux-${arch}.tar.gz" \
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

# Hero Core as a service (#153): CoreServer on port 1818 for clients that connect with
# connectionToCore: { host, authToken }. Needs HERO_CORE_AUTH_TOKEN (32+ characters) at run time.
#   docker build -f docker/Dockerfile --secret id=npmrc,src=$HOME/.npmrc --target server -t hero-core-service .
#   docker run --rm --init --shm-size=2g -p 1818:1818 -e HERO_CORE_AUTH_TOKEN=<token> hero-core-service
FROM app AS server
COPY docker/server.js docker/healthcheck.js ./
EXPOSE 1818
# CoreServer answers plain HTTP with 426, so this opens a WebSocket with the token instead
HEALTHCHECK --interval=30s --timeout=10s --start-period=20s CMD ["node", "healthcheck.js"]
CMD ["node", "server.js"]

# The default target (no --target) stays the example
FROM app AS example
