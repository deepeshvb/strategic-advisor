# Security — cloud agents & Lobster Console UI

Chanakya has broad Microsoft Graph access (mailboxes, Teams, calendar). Treat the Render backend and Vercel UI as high-sensitivity systems.

## Current posture (honest)

| Surface | Risk if open | Mitigation in this repo |
| --- | --- | --- |
| Twilio WhatsApp/email webhooks | Spoofed messages | Keep Twilio signature validation on; numbers allowlisted in Config |
| `/api/config`, companies, secrets | Full takeover of credentials & Graph | `DASHBOARD_ACCESS_TOKEN` required on API when set |
| Vercel UI URL | Anyone who finds the URL can open the SPA | Unlock gate + **Vercel Deployment Protection** |
| Render env secrets | Leak = Graph + Twilio + AI keys | Secrets only in Render dashboard; never commit `.env` |
| Graph app permissions | App-only tenant access | Least privilege Azure app; admin consent audit |

Without `DASHBOARD_ACCESS_TOKEN`, the Config API is reachable on the public webhook host. Set the token immediately after deploy.

## Required hardening (do these)

1. **Set `DASHBOARD_ACCESS_TOKEN` on Render**  
   Long random string (32+ chars). Redeploy. Unlock Lobster Console with that token (sessionStorage for the tab).

2. **Vercel Deployment Protection**  
   Project → Settings → Deployment Protection → **Vercel Authentication** or Password Protection so only you (or your team) can load `strategic-advisor.vercel.app`.

3. **Twilio**  
   Validate request signatures; only authorized WhatsApp numbers get agent replies.

4. **Azure app**  
   Review application permissions; prefer least privilege; rotate `clientSecret` on a schedule; restrict who can consent.

5. **CORS / FRONTEND_URL**  
   Keep `FRONTEND_URL=https://strategic-advisor.vercel.app` so browser CORS is not `*`.

6. **Rotate on suspicion**  
   Twilio auth token, SendGrid key, Anthropic key, Azure client secret, dashboard token.

## What this does *not* replace

- Full SSO (Okta/Google Workspace) for the UI — use Vercel Auth / password until you add it  
- Network isolation of Graph — the agent still calls Microsoft from Render; protect the token that can *trigger* those calls  
- Employee privacy / legal compliance for mailbox monitoring — keep company policy + consent current  

## Chanakya schedule (ops)

| When | What |
| --- | --- |
| **08:00 ET** | Morning briefing (sentiment + take care of today) via WhatsApp + email |
| **18:00 ET** | Evening briefing (review & address tomorrow) via WhatsApp + email |
| **Friday 18:30 ET** | Chanakya weekly review (full-tenant past week + next-week prep; after evening brief) via WhatsApp + email |
| **~15 min before meetings** | Reminder email + WhatsApp with start time, attendees, purpose, and prep notes (never a bare one-liner; no phone call) |
| **After accepted Teams meetings** | Meeting minutes from Graph transcript → Claude (purpose / attendees / discussed / actions) → email (+ optional WhatsApp notice + optional Notion); no dial-in |
| **Urgent only** | Monitoring alerts (non-urgent suppressed) |
| **Morning once** | StarkNavigator stock recommendations (no mid-day buy spam) |
| **22:00–05:00 ET** | No agent-initiated voice calls |

## Chief of Staff — capability improvement

Model-maker API keys can be pasted in Console → Chanakya → LLM Strategy (stored on the backend; responses never return the raw key) or set as Render env vars. Chief of Staff queries every maker that has a key at the same time, and uses a single maker only when that is the only key saved. Before recommending, CoS researches the public web with every configured search agent (Brave plus Claude, Grok, OpenAI, and Gemini when those keys exist) and compares those findings to your agent catalog + org config/cache subjects. Challenge pages and empty scrapes are discarded, so a digest that says web research ran means real titles/URLs came back. It **proposes** ranked improvements, invents **new internal agents** and **marketable agent product ideas**, and may auto-apply **safe config toggles only** when you enable that option. You can **approve** an idea via WhatsApp/email (`BUILD B1` / `BUILD <name>`) or Console; that applies config upgrades or stores a **build brief** for engineering — it still does **not** pull untrusted code from the internet or auto-push new agent features to git. Org signals use subjects/metadata already in the briefing cache — not full mail bodies sent to third-party search engines.

| When | What |
| --- | --- |
| **Every ~30 min** | Health check (WhatsApp only when new issues appear) |
| **Every 24h** (config 6–168h) | Capability improve + invent cycle |
| **At most ~every 20h** | Recommendation digest to WhatsApp and email when ideas exist |
