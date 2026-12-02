# Home Assistant app for The Burrow. Builds the app from this repository at build time,
# so bump `version` in config.yaml to pick up new commits.
FROM oven/bun:1

ARG BUILD_VERSION
ARG BURROW_REPO=https://github.com/andretiltman/the-burrow.git
ARG BURROW_REF=main

RUN apt-get update \
 && apt-get install -y --no-install-recommends git ca-certificates \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
RUN echo "building ${BUILD_VERSION}" \
 && git clone --depth 1 --branch "${BURROW_REF}" "${BURROW_REPO}" /app \
 && bun install --frozen-lockfile \
 && bun run build

COPY run.sh /run.sh
RUN chmod +x /run.sh

ENV NODE_ENV=production
CMD ["/run.sh"]
