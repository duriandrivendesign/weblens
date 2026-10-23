FROM node:22.23.4-alpine3.24 AS build
WORKDIR /app
COPY package.json ./
RUN npm install
COPY . .
RUN npx tsc

FROM node:22.23.4-alpine3.24
WORKDIR /app
COPY --from=build /app/dist ./dist
COPY --from=build /app/sdk ./sdk
COPY --from=build /app/node_modules ./node_modules
COPY package.json ./
EXPOSE 8080
CMD ["node", "dist/server/cli.js"]
