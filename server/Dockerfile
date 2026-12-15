# Use the repository root as build context. No credentials go into the image.
FROM node:24-bookworm-slim
WORKDIR /app
COPY server/main.mjs server/provider.mjs server/budget.mjs ./server/
COPY assets/music.js ./assets/
COPY assets/lab/arrange.js assets/lab/catalog.js assets/lab/intent.js ./assets/lab/
ENV NODE_ENV=production PORT=8787
# Prepare the mounted quota directory at runtime, then drop root permissions.
CMD ["sh","-c","mkdir -p /data && chown node:node /data && exec su -s /bin/sh node -c 'exec node server/main.mjs'"]
