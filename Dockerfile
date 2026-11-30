FROM node:22-alpine AS build
WORKDIR /app
COPY package.json pnpm-lock.yaml* ./
RUN corepack enable && pnpm install --frozen-lockfile
COPY . .
ARG MACROPLAN_BUILD_ID
ENV MACROPLAN_BUILD_ID=$MACROPLAN_BUILD_ID
RUN pnpm build

FROM node:22-alpine
WORKDIR /app
COPY package.json pnpm-lock.yaml ./
RUN corepack enable && pnpm install --prod --frozen-lockfile
COPY server ./server
COPY --from=build /app/dist ./dist
ENV MACROPLAN_STATIC=/app/dist MACROPLAN_DB=/data/macroplan.db PORT=80
EXPOSE 80
CMD ["node", "server/main.ts"]
