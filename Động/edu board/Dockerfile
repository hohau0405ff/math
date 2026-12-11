FROM node:20-alpine

WORKDIR /app

COPY package.json package-lock.json* ./
RUN npm install --omit=dev

COPY . .
RUN mkdir -p /uploads

ENV NODE_ENV=production
ENV PORT=3080
ENV UPLOAD_DIR=/uploads

EXPOSE 3080

ENTRYPOINT ["sh", "/app/docker-entrypoint.sh"]
