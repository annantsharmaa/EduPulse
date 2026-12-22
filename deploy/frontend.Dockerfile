FROM node:22-bookworm-slim AS builder
WORKDIR /src
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
# Never expose demo quick-login buttons in an image.
ENV VITE_DEMO_MODE=false VITE_API_URL=/api/v1 REACT_APP_DEMO_MODE=false REACT_APP_API_URL=/api/v1
RUN npm run build \
    && mkdir /site \
    && if test -f dist/index.html; then cp -a dist/. /site/; elif test -f build/index.html; then cp -a build/. /site/; else echo 'Frontend build did not create index.html' >&2; exit 1; fi

FROM caddy:2-alpine
COPY deploy/Caddyfile /etc/caddy/Caddyfile
COPY --from=builder /site/ /srv/
EXPOSE 80 443
