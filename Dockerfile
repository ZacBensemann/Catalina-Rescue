FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --include=dev
COPY vite.config.ts tsconfig.json index.html ./
COPY src ./src
COPY server ./server
COPY public ./public
COPY concepts/1_mayday_pacific_concept.jpg ./concepts/
RUN VITE_PUBLIC_BUILD=true npm run build

FROM node:24-alpine
WORKDIR /app
COPY --from=build /app/dist ./dist
COPY server/playlist.mjs server/weapons.mjs server/hosted.mjs server/relay.mjs server/arena.mjs server/rescue.mjs server/rescue-ground.mjs server/pacific-islands.mjs server/arena-codec.mjs server/flags.mjs server/flag-launch.mjs server/orders.mjs server/carrier-sites.mjs server/queenstown-grid.mjs server/wanaka-grid.mjs server/highlands.mjs server/control.mjs server/fire.mjs server/contacts.mjs server/round-clock.mjs server/flood.mjs server/bots.mjs server/voice.mjs ./server/
USER node
ENV PORT=8080
EXPOSE 8080
CMD ["node","server/hosted.mjs"]
