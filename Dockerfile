FROM node:22-slim AS deps
WORKDIR /app
RUN apt-get update -y && apt-get install -y openssl && rm -rf /var/lib/apt/lists/*
COPY package*.json ./
RUN npm ci --ignore-scripts

# Tests. Built only on request (deploy.sh: --target test) and starts from "deps",
# so no production settings reach the tests. A failing test fails the build.
FROM deps AS test
COPY . .
ENV DATABASE_URL="postgresql://x:x@localhost:5432/build_test" DATABASE_SSL=false TZ=UTC
RUN npx prisma generate && npm test

FROM node:22-slim AS builder
WORKDIR /app
RUN apt-get update -y && apt-get install -y openssl && rm -rf /var/lib/apt/lists/*
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# Public values baked into the browser code at build time. Passed as build args
# from docker-compose.yml (which reads them from .env) because .env itself is
# kept out of the image (.dockerignore).
# Not secrets: used to build the Content-Security-Policy (next.config.ts).
ARG AWS_REGION
ARG AWS_S3_BUCKET_NAME
ARG NEXT_PUBLIC_REALTIME
ARG NEXT_PUBLIC_SENTRY_DSN
ARG NEXT_PUBLIC_SITE_URL
ARG NEXT_PUBLIC_COMPANY_LEGAL_NAME
ARG NEXT_PUBLIC_COMPANY_ADDRESS
ARG NEXT_PUBLIC_COMPANY_GSTIN
ARG NEXT_PUBLIC_COMPANY_TAGLINE
ARG NEXT_PUBLIC_COMPANY_SUPPORT_EMAIL
ARG NEXT_PUBLIC_COMPANY_PHONE
ARG NEXT_PUBLIC_COMPANY_WEBSITE
ARG NEXT_PUBLIC_COMPLAINT_PHONE_ACCOUNTS
ARG NEXT_PUBLIC_COMPLAINT_PHONE_HR
ARG NEXT_PUBLIC_COMPLAINT_PHONE_IT
ENV AWS_REGION=$AWS_REGION \
    AWS_S3_BUCKET_NAME=$AWS_S3_BUCKET_NAME \
    NEXT_PUBLIC_REALTIME=$NEXT_PUBLIC_REALTIME \
    NEXT_PUBLIC_SENTRY_DSN=$NEXT_PUBLIC_SENTRY_DSN \
    NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL \
    NEXT_PUBLIC_COMPANY_LEGAL_NAME=$NEXT_PUBLIC_COMPANY_LEGAL_NAME \
    NEXT_PUBLIC_COMPANY_ADDRESS=$NEXT_PUBLIC_COMPANY_ADDRESS \
    NEXT_PUBLIC_COMPANY_GSTIN=$NEXT_PUBLIC_COMPANY_GSTIN \
    NEXT_PUBLIC_COMPANY_TAGLINE=$NEXT_PUBLIC_COMPANY_TAGLINE \
    NEXT_PUBLIC_COMPANY_SUPPORT_EMAIL=$NEXT_PUBLIC_COMPANY_SUPPORT_EMAIL \
    NEXT_PUBLIC_COMPANY_PHONE=$NEXT_PUBLIC_COMPANY_PHONE \
    NEXT_PUBLIC_COMPANY_WEBSITE=$NEXT_PUBLIC_COMPANY_WEBSITE \
    NEXT_PUBLIC_COMPLAINT_PHONE_ACCOUNTS=$NEXT_PUBLIC_COMPLAINT_PHONE_ACCOUNTS \
    NEXT_PUBLIC_COMPLAINT_PHONE_HR=$NEXT_PUBLIC_COMPLAINT_PHONE_HR \
    NEXT_PUBLIC_COMPLAINT_PHONE_IT=$NEXT_PUBLIC_COMPLAINT_PHONE_IT
ENV DATABASE_URL="postgresql://x:x@localhost:5432/x" DATABASE_SSL=false
RUN npx prisma generate && npm run build

FROM node:22-slim AS runner
WORKDIR /app
RUN apt-get update -y && apt-get install -y openssl && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production TZ=UTC
# Owned by "node" because the server writes its page and image cache under .next.
COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static
COPY --from=builder /app/public ./public
COPY --from=builder /app/certs ./certs
# Run as the unprivileged user that ships with the Node image, never as root.
USER node
EXPOSE 3000
CMD ["node", "server.js"]