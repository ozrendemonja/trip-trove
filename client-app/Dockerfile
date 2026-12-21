FROM node:24-alpine AS build
WORKDIR /app
COPY package.json yarn.lock ./
RUN --mount=type=cache,target=/root/.yarn YARN_CACHE_FOLDER=/root/.yarn yarn install --frozen-lockfile

COPY openapi-ts.config.ts tsconfig.json .prettierrc ./
COPY openapi-doc/api-docs.json ./openapi-doc/
RUN yarn openapi-ts

COPY index.html vite.config.mts ./
COPY src ./src
RUN yarn vite build

FROM nginx:1.27.4-alpine
COPY nginx.conf /etc/nginx/nginx.conf
COPY --from=build /app/build /usr/share/nginx/html
CMD ["nginx", "-g", "daemon off;"]