# One long-running Node process. In-memory sessions are not shared across instances.
FROM node:22-bookworm-slim

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build && npm prune --omit=dev

ENV NODE_ENV=production
ENV MOCK_MODE=true
ENV PORT=3000

EXPOSE 3000

CMD ["node", "dist/server.js"]
