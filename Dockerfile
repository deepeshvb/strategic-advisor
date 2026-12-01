# Lobster Console / Strategic Advisor — always-on agent backend
FROM node:22-bookworm-slim

WORKDIR /app

# ffmpeg for WhatsApp voice-note transcription (ffmpeg-static may also ship a binary)
RUN apt-get update \
  && apt-get install -y --no-install-recommends ffmpeg ca-certificates \
  && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY backend ./backend
COPY src/prompts ./src/prompts

ENV NODE_ENV=production
ENV CLOUD_DEPLOY=1
ENV HOST=0.0.0.0
ENV DATA_DIR=/data
# Render/Fly inject PORT; default for local docker runs
ENV PORT=3000

RUN mkdir -p /data
VOLUME ["/data"]

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "backend/server.js"]
