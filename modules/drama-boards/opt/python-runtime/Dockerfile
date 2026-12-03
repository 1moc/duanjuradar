# Site-local interpreter for drama-radar collect/build (needs Python >= 3.11).
# Does not replace the host system Python or other sites' runtimes.
FROM node:24-trixie-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 ca-certificates \
 && rm -rf /var/lib/apt/lists/* \
 && python3 --version
