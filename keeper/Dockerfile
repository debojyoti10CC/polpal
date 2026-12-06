# Rugo Markets keeper + Market Agent. Secrets come from the platform at runtime:
#   KEEPER_SECRET_KEY (JSON byte array), COINGECKO_API_KEY, RPC_URL.
# State (market registry, evidence, feed) lives in DATA_DIR: mount a volume there.
FROM node:20-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY tsconfig.json ./
COPY src ./src
ENV NODE_ENV=production DATA_DIR=/data PORT=8080
EXPOSE 8080
CMD ["npx", "tsx", "src/keeper.ts"]
