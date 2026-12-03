# Site-specific short-lived renderer for duanjuradar clue discovery only.
# Chromium via official Playwright; not used by other sites; not a system package install.
FROM node:24-trixie-slim
ENV PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers \
    NODE_PATH=/usr/local/lib/node_modules \
    LANG=C.UTF-8
ARG PLAYWRIGHT_VERSION=1.64.1
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates \
  && npm install -g "playwright@${PLAYWRIGHT_VERSION}" \
  && npx --yes "playwright@${PLAYWRIGHT_VERSION}" install --with-deps chromium \
  && chmod -R a+rX /opt/pw-browsers /usr/local/lib/node_modules \
  && rm -rf /var/lib/apt/lists/* /root/.npm /tmp/*
WORKDIR /app
USER 1000:1000
