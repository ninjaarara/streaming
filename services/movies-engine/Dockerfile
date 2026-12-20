# Pin Bun for compatibility with the provider extractors.
FROM oven/bun:1.3.13-alpine
RUN apk add --no-cache ffmpeg
WORKDIR /app
COPY package.json bun.lock* ./
COPY patches/ patches/
RUN bun install --frozen-lockfile
COPY src/ src/
COPY public/ public/
EXPOSE 3000
USER bun
CMD ["bun", "src/index.js"]
