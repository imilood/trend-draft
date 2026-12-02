FROM node:24-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build:web
ENV NODE_ENV=production PORT=8080 DB_PATH=/data/trenddraft.sqlite SOLANA_KEYPAIR_PATH=/data/committer-keypair.json
EXPOSE 8080
CMD ["npm", "start"]
