# DÔCTÔLI ops console (Next.js). NEXT_PUBLIC_API_URL is inlined at build time.
FROM node:22-alpine AS build
WORKDIR /repo
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages ./packages
COPY apps/ops/package.json ./apps/ops/package.json
RUN npm ci --no-audit --no-fund
COPY apps/ops ./apps/ops
ARG NEXT_PUBLIC_API_URL
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL \
    NEXT_TELEMETRY_DISABLED=1
RUN npm run build -w apps/ops

FROM node:22-alpine
WORKDIR /repo
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
COPY --from=build /repo ./
EXPOSE 3002
CMD ["npm", "run", "start", "-w", "apps/ops"]
