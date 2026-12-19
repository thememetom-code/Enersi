# ENERSI app image: Next.js standalone server + scripts (migrations, nightly copy).
FROM node:22-bookworm-slim AS deps
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

FROM deps AS build
COPY . .
RUN pnpm build

FROM node:22-bookworm-slim AS run
LABEL org.opencontainers.image.source=https://github.com/thememetom-code/Enersi
WORKDIR /app
ENV NODE_ENV=production TZ=Asia/Tashkent HOSTNAME=0.0.0.0 PORT=3000
RUN corepack enable && useradd -r -u 1001 enersi
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
# Scripts run with tsx from the full dependency tree.
COPY --from=deps /app/node_modules /opt/tools/node_modules
COPY --from=build /app/package.json /app/tsconfig.json /opt/tools/
COPY --from=build /app/src /opt/tools/src
COPY --from=build /app/scripts /opt/tools/scripts
COPY --from=build /app/drizzle /opt/tools/drizzle
USER enersi
EXPOSE 3000
CMD ["node", "server.js"]
