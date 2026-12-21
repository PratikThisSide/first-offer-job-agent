FROM node:24-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --no-fund
RUN apt-get -o Acquire::Max-FutureTime=21600 update && apt-get install -y --no-install-recommends libnss3 libatk-bridge2.0-0 libxcomposite1 libxdamage1 libxfixes3 libxrandr2 libgbm1 libasound2 libcups2 libpango-1.0-0 libcairo2 libxkbcommon0 fonts-liberation && apt-get clean
COPY . .
RUN node build.js
CMD ["node","src/core/server.js"]



