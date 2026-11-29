FROM node:24-bookworm-slim

WORKDIR /app
ENV NODE_ENV=production

RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl \
    && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
RUN npm ci --include=dev

COPY . .
RUN npx prisma generate && VITE_API_URL=/api npm run build

EXPOSE 4000
USER node
CMD ["sh", "-c", "npx prisma migrate deploy && npm start"]
