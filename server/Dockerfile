FROM node:24-slim

# The Prisma schema engine (used by `migrate deploy`) needs OpenSSL.
RUN apt-get update && apt-get install -y --no-install-recommends openssl \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npx prisma generate

EXPOSE 4000
# Apply any pending migrations, load seed data (idempotent), then start.
CMD ["sh", "-c", "npx prisma migrate deploy && npx prisma db seed && npm start"]
