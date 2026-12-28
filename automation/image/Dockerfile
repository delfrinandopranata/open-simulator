# open-simulator with its browsers, for machines that have Docker. Built by automation/image.mjs
# from a published version. Android and iOS run in the cloud from here, with the `cloud` command.
FROM node:24-bookworm-slim

# A new week builds the system part again, with the fixes of Debian.
ARG WEEK
ARG PLAYWRIGHT
ENV PLAYWRIGHT_BROWSERS_PATH=/browsers
# Before the code, so that a new version only downloads what is new.
RUN echo "$WEEK" > /etc/image-week \
  && apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates git tini \
  && npx -y "playwright-core@$PLAYWRIGHT" install --with-deps chromium webkit firefox \
  && rm -rf /var/lib/apt/lists/* /root/.npm \
  && git config --system --add safe.directory /work \
  # Any user may run it, such as the one who owns the folder at /work.
  && chmod 1777 /home/node \
  && install -d -m 1777 /work

ENV NODE_ENV=production HOME=/home/node
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund && rm -rf /home/node/.npm
COPY action.yml LICENSE README.md ./
COPY bin bin
COPY examples examples
COPY src src
COPY templates templates

USER node
WORKDIR /work
# tini ends the processes that a browser leaves behind.
ENTRYPOINT ["tini", "--", "node", "/app/bin/open-simulator.js"]
CMD ["mcp"]
