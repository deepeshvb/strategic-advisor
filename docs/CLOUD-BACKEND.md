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
3. **Lock access:** set `DASHBOARD_ACCESS_TOKEN` on Render, unlock the UI with that token, and turn on Vercel Deployment Protection. See [SECURITY.md](./SECURITY.md).

## Local development

Unchanged: `npm run start:backend` (port 3000) + `npm run dev` (Vite proxies `/api`).

## Notes

- Persistent agent state (config, Henry trips, Beer Mule state) lives on the Render disk at `/data` via `DATA_DIR`.
- Free Render web services sleep; use at least the **starter** plan so monitoring and webhooks stay awake.
- **Mailbox coverage:** Use Render **Standard (2GB)** with `CLOUD_BRIEFING_MAX_USERS=300` (code ceiling 500). Every briefing still does a **full** Graph scan (read + unread). Morning, evening, weekly, and week-ahead briefs tell the CEO whether all enabled companies and mailboxes were checked; they mention a mailbox count only when some mailboxes could not be read. `/data/briefing-memory.json` tracks covered items and open concerns so the next brief leads with **NEW** items plus **STILL OPEN / unaddressed** items from prior briefs (not a full rewrite). Confirm at `https://webhook.lobstermoltys.com/health` → `briefingCaps` / `briefingMemory` / `briefingSnapshot`.
- **Teams / calendar in briefings:** Live briefings scan employees’ joined Teams **channels** (`CLOUD_BRIEFING_TEAMS_USERS`, default 300) and calendars (`CLOUD_BRIEFING_CALENDAR_USERS`, default 300). CEO pull still includes **1:1/group chats** (`Chat.Read.All`); bulk employee pulls skip chats to avoid OOM/hangs. Expansion is soft-capped (`CLOUD_BRIEFING_TEAMS_EXPAND_TIMEOUT_MS`, default 15 min) so a hung Teams sweep cannot discard a completed mail scan. Graph concurrency defaults to 3. Azure app needs application permissions with admin consent: `Calendars.Read`, `ChannelMessage.Read.All`, and **`Chat.Read.All`**.
- Do not commit `.env.backend`. Secrets belong only in the Render dashboard.
- **Exit 139 / “exceeded its memory limit”:** starter is ~512MB. Enterprise Graph mailbox scans OOM the box. Cloud mode hard-caps Graph/IMAP, serializes heavy work, slims cached payloads, and skips refresh when RSS is high (`CLOUD_*` / `CHANNEL_CACHE_*`). For full-tenant monitoring, upgrade the Render instance. Check `/health` for `memory.rssMB` and `version`.
- **Briefings vs chat cache:** the background channel cache stays lean (`CHANNEL_CACHE_MAX_USERS` ≈ 8) so the service stays alive. Live briefings **never** fall back to that lean cache (it produced truncated ~40-mailbox / duplicated-company JSON). They use a dedicated wider pull, then persist `/data/briefing-channel-snapshot.json` when coverage ≥ `CLOUD_BRIEFING_MIN_MAILBOXES` (default 80). If the live pull is skipped/thin, the last-good snapshot is used instead.
- **Weekly review:** Friday **18:30 ET** by default (after the 18:00 evening brief). Uses the same full-tenant Graph path as daily briefs — **no** Graph `receivedSince` filter (that collapsed packs to CEO-only). Prefers a fresh briefing snapshot when available, otherwise a dedicated pull with calendar lookback; week window is applied after the pull. Snapshot fallback for weekly allows up to ~36h so a morning snapshot can still rescue an evening failure.
