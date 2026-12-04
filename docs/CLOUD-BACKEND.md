# Cloud backend for Lobster Console agents

Moves Chanakya / Henry / Beer Mule / Kandidly off the laptop + Cloudflare tunnel onto an always-on host, while keeping the Vercel UI.

## Architecture

| Piece | Where it runs |
| --- | --- |
| UI (Lobster Console) | Vercel — `https://strategic-advisor.vercel.app` |
| Agent backend (webhooks, cron, APIs) | Render Docker service (this repo’s `Dockerfile`) |
| Public agent URL | `https://webhook.lobstermoltys.com` (point DNS/proxy at Render) |

`vercel.json` rewrites `/api`, `/webhook`, and `/health` to that public URL. Optionally set `VITE_BACKEND_URL` on the Vercel project to the same origin.

## Deploy (Render)

1. Push this branch and open [Render Blueprints](https://dashboard.render.com/blueprints); connect `deepeshvb/strategic-advisor`.
2. Create the `lobster-console-backend` service from `render.yaml`.
3. In the Render dashboard, set every secret marked `sync: false` (Twilio, Anthropic, email, etc.). Copy values from your laptop’s `.env.backend`.
4. Set `BACKEND_URL=https://webhook.lobstermoltys.com` (or the `onrender.com` URL until DNS is ready).
5. Confirm `https://<service>.onrender.com/health` returns JSON `status: running`.
6. Copy `backend/companies-config.json` and `backend/config.json` from the laptop into the Render disk at `/data` (Shell tab or one-shot SCP), or re-save them from the Config Dashboard once the UI talks to the cloud API.

## DNS / Twilio cutover

1. In Cloudflare, stop routing `webhook.lobstermoltys.com` through the laptop tunnel.
2. CNAME (or Cloudflare proxy) `webhook.lobstermoltys.com` → your Render service hostname.
3. Twilio WhatsApp/SMS “When a message comes in” should stay:
   `https://webhook.lobstermoltys.com/webhook/whatsapp`
4. Send a test WhatsApp; you should get a reply without the laptop online.
5. On the laptop: stop `StrategicAdvisorBackend`, Watchdog, and `cloudflared` so you do not run two backends.

## Vercel UI

After the backend is reachable at the public URL:

1. Redeploy Vercel (so `vercel.json` rewrites apply), **or**
2. Set env `VITE_BACKEND_URL=https://webhook.lobstermoltys.com` and redeploy.

## Local development

Unchanged: `npm run start:backend` (port 3000) + `npm run dev` (Vite proxies `/api`).

## Notes

- Persistent agent state (config, Henry trips, Beer Mule state) lives on the Render disk at `/data` via `DATA_DIR`.
- Free Render web services sleep; use at least the **starter** plan so monitoring and webhooks stay awake.
- **Mailbox coverage:** Use Render **Standard (2GB)** with `CLOUD_BRIEFING_MAX_USERS=300` (code ceiling 500). Config Dashboard “Max employees to monitor” does **not** limit briefings. The first successful company briefing discovers mailboxes and saves a locked roster to `/data/briefing-roster.json`. Later briefings **only re-check that roster** (mail + Teams + calendar targets), pulling both **read and unread** in the window since the last briefing. Set `CLOUD_BRIEFING_REFRESH_ROSTER=1` once to rediscover the full directory. Confirm live caps/roster at `https://webhook.lobstermoltys.com/health` → `briefingCaps` / `briefingRoster`.
- **Teams / calendar in briefings:** Live briefings also scan additional employees’ joined Teams channels (`CLOUD_BRIEFING_TEAMS_USERS`, default 40) and calendars (`CLOUD_BRIEFING_CALENDAR_USERS`, default 60) with bounded Graph concurrency (`CLOUD_BRIEFING_GRAPH_CONCURRENCY`, default 3). This is still a sample of joined teams/channels per user — not a full tenant `/teams` crawl or private chats. Azure app needs `Calendars.Read` + channel message read permissions with admin consent.
- Do not commit `.env.backend`. Secrets belong only in the Render dashboard.
- **Exit 139 / “exceeded its memory limit”:** starter is ~512MB. Enterprise Graph mailbox scans OOM the box. Cloud mode hard-caps Graph/IMAP, serializes heavy work, slims cached payloads, and skips refresh when RSS is high (`CLOUD_*` / `CHANNEL_CACHE_*`). For full-tenant monitoring, upgrade the Render instance. Check `/health` for `memory.rssMB` and `version`.
- **Briefings vs chat cache:** the background channel cache stays lean (`CHANNEL_CACHE_MAX_USERS` ≈ 8) so the service stays alive. Live briefings use a separate wider pull (`CLOUD_BRIEFING_MAX_USERS` ≈ 300 × `CLOUD_BRIEFING_MESSAGES_PER_USER` ≈ 8, plus multi-user Teams/calendar). Raise those env vars or the Render plan if you need closer parity.
