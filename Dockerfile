FROM node:26-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
ENV PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1
RUN npm ci
COPY . .
RUN npm run build

FROM node:26-slim
WORKDIR /app
ENV NODE_ENV=production DB_FILE=/data/training.db BACKUP_DIR=/backups
COPY package.json ./
COPY server server
COPY shared shared
COPY scripts scripts
COPY --from=build /app/dist dist
RUN mkdir /data /backups && chown node:node /data /backups
USER node
EXPOSE 8080
HEALTHCHECK CMD ["node", "-e", "fetch('http://127.0.0.1:8080/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "server/main.ts"]
