FROM node:24-alpine AS web
WORKDIR /app/web
COPY web/package.json web/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY shared /app/shared
COPY web ./
RUN npm run build

FROM node:24-alpine
ENV NODE_ENV=production DATA_DIR=/data PORT=8080
WORKDIR /app
COPY package.json ./
COPY shared ./shared
COPY admin/src ./admin/src
COPY admin/migrations ./admin/migrations
COPY xem/src ./xem/src
COPY xem/public ./xem/public
COPY server ./server
COPY --from=web /app/admin/public ./admin/public
USER node
EXPOSE 8080
CMD ["node", "server/index.js"]
