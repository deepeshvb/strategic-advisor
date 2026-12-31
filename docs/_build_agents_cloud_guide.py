#!/usr/bin/env python3
"""Build Lobster-Console-Agents-Cloud-Deployment-Guide.docx (no cost section).

Includes console screenshots and sample WhatsApp/email message graphics.
Images live under docs/images/doc-ready/ (jpg preferred).
"""
from __future__ import annotations

import os
from docx import Document
from docx.shared import Inches, Pt, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml.ns import qn

HERE = os.path.dirname(__file__)
IMG = os.path.join(HERE, "images", "doc-ready")
OUT_REPO = os.path.join(HERE, "Lobster-Console-Agents-Cloud-Deployment-Guide.docx")
OUT_ART = "/opt/cursor/artifacts/Lobster-Console-Agents-Cloud-Deployment-Guide.docx"
OUT_MD = os.path.join(HERE, "Lobster-Console-Agents-Cloud-Deployment-Guide.md")

CONSOLE = "https://strategic-advisor.vercel.app"
HEALTH = "https://webhook.lobstermoltys.com/health"
WEBHOOK_HOST = "https://webhook.lobstermoltys.com"
WHATSAPP_HOOK = f"{WEBHOOK_HOST}/webhook/whatsapp"
EMAIL_HOOK = f"{WEBHOOK_HOST}/webhook/email"
REPO = "deepeshvb/strategic-advisor"


def _img(*names: str) -> str | None:
    for n in names:
        p = os.path.join(IMG, n)
        if os.path.exists(p):
            return p
    return None


def build_doc() -> Document:
    doc = Document()
    for section in doc.sections:
        section.top_margin = Inches(0.75)
        section.bottom_margin = Inches(0.75)
        section.left_margin = Inches(0.9)
        section.right_margin = Inches(0.9)

    styles = doc.styles
    normal = styles["Normal"]
    normal.font.name = "Calibri"
    normal.font.size = Pt(11)
    normal._element.rPr.rFonts.set(qn("w:eastAsia"), "Calibri")

    def set_heading_font(style_name, size, color_hex=None):
        st = styles[style_name]
        st.font.name = "Calibri"
        st.font.size = Pt(size)
        st.font.bold = True
        if color_hex:
            st.font.color.rgb = RGBColor.from_string(color_hex)

    set_heading_font("Title", 24, "1A365D")
    set_heading_font("Heading 1", 16, "1A365D")
    set_heading_font("Heading 2", 13, "2C5282")
    set_heading_font("Heading 3", 11, "2D3748")

    def bullets(items):
        for item in items:
            doc.add_paragraph(item, style="List Bullet")

    def numbered(items):
        for item in items:
            doc.add_paragraph(item, style="List Number")

    def table(headers, rows):
        t = doc.add_table(rows=1 + len(rows), cols=len(headers))
        t.style = "Table Grid"
        for i, h in enumerate(headers):
            t.rows[0].cells[i].text = h
            for p in t.rows[0].cells[i].paragraphs:
                for r in p.runs:
                    r.bold = True
        for ri, row in enumerate(rows):
            for ci, val in enumerate(row):
                t.rows[ri + 1].cells[ci].text = val
        doc.add_paragraph("")

    def note(text):
        p = doc.add_paragraph()
        r = p.add_run("Note: ")
        r.bold = True
        p.add_run(text)

    def caption(text: str):
        p = doc.add_paragraph()
        run = p.add_run(text)
        run.italic = True
        run.font.size = Pt(9)
        run.font.color.rgb = RGBColor.from_string("4A5568")
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER

    def add_pic(names, width=6.1, cap: str | None = None):
        path = _img(*names) if isinstance(names, (list, tuple)) else _img(names)
        if not path:
            doc.add_paragraph(f"[Image missing: {names}]")
            return
        doc.add_picture(path, width=Inches(width))
        if cap:
            caption(cap)

    # -------- Title --------
    doc.add_heading("Lobster Console — Agents & Cloud Deployment Guide", level=0)
    p = doc.add_paragraph()
    p.add_run("Strategic Advisor / Lobster Console").bold = True
    doc.add_paragraph(
        "Plain-language, click-by-click instructions to understand the agents, create every account, "
        "deploy the system to the cloud, wire WhatsApp and email, configure the console, and prove it works."
    )
    meta = doc.add_paragraph()
    meta.add_run("Audience: ").bold = True
    meta.add_run("Non-technical operators and admins.\n")
    meta.add_run("Last updated: ").bold = True
    meta.add_run("December 4, 2026 (America/New_York)\n")
    meta.add_run("Production console: ").bold = True
    meta.add_run(f"{CONSOLE}\n")
    meta.add_run("Backend health: ").bold = True
    meta.add_run(HEALTH)

    doc.add_heading("How to use this document", level=1)
    bullets(
        [
            "Part A — What the system is, what each agent does, and where messages go (with graphics)",
            "Part B — Create every account (detailed signup steps)",
            "Part C — Deploy to the cloud in order (Render, DNS, Twilio, Vercel, console config)",
            "Part D — Configure each agent inside Lobster Console (with UI screenshots)",
            "Part E — Everyday WhatsApp/console use + sample messages (WhatsApp / email)",
            "Part F — Troubleshooting",
            "Part G — Glossary and links",
        ]
    )
    note(
        "This guide intentionally does not include dollar estimates. Vendor prices change; "
        "check each vendor’s own pricing page when you choose a plan. Screenshots show the Lobster Console UI; "
        "sample message cards show typical WhatsApp/email content and delivery channels."
    )

    # -------- Part A --------
    doc.add_heading("Part A — What is this system?", level=1)
    doc.add_heading("A1. Two pieces working together", level=2)
    doc.add_paragraph(
        "Think of Lobster Console as two halves that must both be online:"
    )
    bullets(
        [
            f"Lobster Console (website on Vercel) — {CONSOLE}. You use this to turn agents on, paste company credentials, and run one-off tests.",
            f"Backend “brain” (always-on computer on Render) — {WEBHOOK_HOST}. This answers WhatsApp, runs morning/evening schedules, talks to AI and Microsoft 365, and stores config on a disk at /data.",
        ]
    )
    doc.add_paragraph(
        "You mostly talk to the agents on WhatsApp. The website is for setup and diagnostics."
    )

    doc.add_heading("A2. The agents", level=2)
    table(
        ["Agent", "Plain-English job", "How you usually use it"],
        [
            [
                "Chief of Staff",
                "Watches the other agents and core services; alerts you; can refresh a stale data cache; continuously reviews capabilities vs org signals + public best practices; invents new efficiency agents for you and groundbreaking marketable agents to build/release",
                "WhatsApp: cos, cos fix, cos improve, cos invent; Console → Chief of Staff",
            ],
            [
                "Chanakya",
                "Company briefings; full meeting reminders (attendees, purpose, prep notes); Teams transcript → meeting minutes (email + optional Notion); urgent monitoring via Microsoft 365",
                "WhatsApp: brief, meeting prep, help; Console → Chanakya",
            ],
            [
                "Henry",
                "Travel and dining helper (plans, reminders, optional price watch)",
                "Console → Henry; WhatsApp confirmations",
            ],
            [
                "StarkNavigator",
                "Investment / big-purchase advice vs your written rules; optional morning stock digest",
                "Console → StarkNavigator; needs Alpha Vantage for live quotes",
            ],
            [
                "Beer Mule",
                "Tracks scarce beer “hunts” and messages when spotted",
                "Console → Beer Mule; WhatsApp: Track beer …",
            ],
            [
                "Kandidly",
                "Scores candidates against a job description",
                "Console → Kandidly; WhatsApp: Screen … for …",
            ],
        ],
    )
    doc.add_paragraph(
        "Typical Chanakya rhythm (Eastern Time, as commonly configured): ~8:00 AM morning briefing; "
        "~6:00 PM evening briefing; ~15 minutes before each meeting a Reminder on email + WhatsApp that includes "
        "start time, attendees, purpose, and prep notes (never a one-line “starts at” nudge; no phone call); "
        "after accepted Teams meetings end, minutes from the Graph transcript → Claude → email (+ optional Notion), "
        "checked about every 30 minutes; urgent-only alerts; no unsolicited voice calls 10:00 PM–5:00 AM."
    )

    doc.add_heading("A2b. Chief of Staff — full job description", level=2)
    doc.add_paragraph(
        "Chief of Staff is the meta-agent over the fleet. It does three jobs: keep agents healthy, "
        "improve what existing agents already do, and invent new agents (for you, and for the market)."
    )
    doc.add_heading("1) Health monitoring & safe remediations", level=3)
    bullets(
        [
            "Checks platform readiness: Twilio, Claude/Anthropic, email, dashboard auth on cloud, memory pressure.",
            "Checks each agent (Chanakya, Henry, StarkNavigator, Beer Mule, Kandidly) for enablement and common failure modes (stale channel cache, missing stock API key, empty Beer Mule hunts shown as sleeping — not a failure).",
            "Runs on a schedule (default every ~30 minutes) and on WhatsApp `cos` / `cos fix`.",
            "When auto-remediate is on, can safely refresh a stale Microsoft Graph / channel data cache. It does not rewrite agent code.",
            "WhatsApp alerts when new failures appear; recovery notice when things clear.",
        ]
    )
    doc.add_heading("2) Continuous capability improvement (existing agents)", level=3)
    bullets(
        [
            "Inventories what each agent already can do (catalog + your config flags).",
            "Reads org signals: companies/channels, briefing memory, sample email subjects from the cache (not full bodies sent to search engines).",
            "Optional public web research (Brave, or the configured cloud provider: Claude, Grok, OpenAI, or Gemini) on how similar executive / travel / hiring / investment agents are used.",
            "Proposes ranked upgrades: config toggles, process/cadence changes, or feature ideas that would need engineering.",
            "Optional auto-apply of high-priority safe config gaps only (example: calendar/Teams is configured but meeting prep is off → turn meeting prep on). Feature ideas stay as recommendations — no blind auto-coding from the web.",
            "Scheduled about every 24 hours (configurable), or on demand via WhatsApp `cos improve` / Console → Run capability review.",
        ]
    )
    doc.add_heading("3) New-agent ideation (you + market)", level=3)
    bullets(
        [
            "new_agent ideas: bots you should create for personal and multi-company efficiency that do not duplicate Chanakya / Henry / Stark / Beer Mule / Kandidly / CoS.",
            "market_agent ideas: groundbreaking agents almost nobody ships yet that you could build and release as a product (differentiator + go-to-market notes).",
            "Uses the same org signals + web white-space research; ideas include proposed name, audience, problem, rationale, build complexity.",
            "On demand: WhatsApp `cos invent` / `new agents`, or Console → Invent new agents. Also included in the regular improve cycle when ideation is enabled.",
            "Ideas are recommendations only — CoS does not auto-scaffold or deploy new agents.",
        ]
    )
    table(
        ["WhatsApp", "What you get"],
        [
            ["cos / chief of staff", "Health report across the fleet"],
            ["cos fix", "Health check + safe remediations"],
            ["cos improve / improve agents", "Fleet upgrades + new/market agent ideas"],
            ["cos invent / new agents / invent agents", "Ideation-only: efficiency + marketable agents"],
            ["BUILD B1 / BUILD <name> / approve <name>", "Green-light an idea (WhatsApp or email reply) → config apply or build brief"],
        ],
    )

    doc.add_heading("A3. Where each agent sends messages", level=2)
    add_pic(
        ["00-agent-channel-map.jpg", "00-agent-channel-map.png"],
        6.2,
        "Figure A1 — Agent → channel map (WhatsApp / Email / Phone / Notion)",
    )
    table(
        ["Agent", "Typical messages", "WhatsApp", "Email", "Phone", "Other"],
        [
            ["Chief of Staff", "Health OK/WARN, remediations; capability + new/market agent digests", "Yes", "Yes", "—", "Console"],
            ["Chanakya", "Briefings; meeting prep Reminder; meeting minutes; urgent", "Yes", "Yes", "No (prep)", "Notion (optional minutes)"],
            ["Henry", "Trip plans; reservation-window / price alerts; appointment reminders", "Yes", "Yes", "Yes (reminders)", "—"],
            ["StarkNavigator", "Morning digest; hot-buy alerts", "Yes", "Yes", "—", "—"],
            ["Beer Mule", "Hunt spotted alerts", "Yes", "—", "—", "Console"],
            ["Kandidly", "Screening summary + full report", "Yes (summary)", "Yes (full)", "—", "—"],
        ],
    )

    doc.add_heading("A4. Big picture flow", level=2)
    bullets(
        [
            "You send a WhatsApp message → Twilio receives it → Twilio calls your Render webhook URL.",
            "Render runs the agent logic → may call Claude (AI) and Microsoft Graph (mail/Teams/calendar).",
            "Render replies on WhatsApp and/or email (SendGrid) and may place a voice call (Twilio).",
            "You change settings in the Vercel console; those settings are saved on Render’s /data disk.",
        ]
    )

    # -------- Part B --------
    doc.add_heading("Part B — Create every account (do this before deploy)", level=1)
    doc.add_paragraph(
        "Create accounts in this order when starting from scratch. Keep a private notes file with every "
        "key you copy. Never put secrets in GitHub, chat, or email screenshots."
    )

    doc.add_heading("B1. GitHub (holds the code)", level=2)
    numbered(
        [
            "Open https://github.com and create an account (or sign in).",
            f"Confirm you can open the repository https://github.com/{REPO} (or your fork of it).",
            "You will later authorize Render and Vercel to read this repository. That is how cloud deploy works.",
            "Optional but recommended: turn on two-factor authentication on your GitHub account.",
        ]
    )

    doc.add_heading("B2. Anthropic — Claude AI", level=2)
    numbered(
        [
            "Open https://console.anthropic.com and create an account.",
            "Complete any email verification Anthropic asks for.",
            "In the console, open API Keys (or Settings → API keys).",
            "Click Create Key. Give it a name such as lobster-console-render.",
            "Copy the key once and store it somewhere safe. You will paste it into Render as ANTHROPIC_API_KEY.",
            "In Anthropic billing/settings, add a payment method if required for API use, and set a spending alert if the console offers one.",
        ]
    )
    note("Without this key, WhatsApp chat and briefings cannot generate AI answers.")

    doc.add_heading("B3. Twilio — WhatsApp, SMS, and voice calls", level=2)
    numbered(
        [
            "Open https://www.twilio.com and Create free account (or sign in).",
            "Verify your email and phone if prompted.",
            "Open the Twilio Console home. Copy Account SID and Auth Token (click to reveal).",
            "Buy or note a Twilio phone number that supports Voice (needed for reminder / meeting-prep calls). Copy it as TWILIO_PHONE_NUMBER (E.164 form like +1…).",
            "For WhatsApp testing: open Messaging → Try it out → Send a WhatsApp message (Sandbox). Join the sandbox from your phone by sending the join code Twilio shows to the sandbox number.",
            "Copy the sandbox WhatsApp sender (often whatsapp:+14155238886) — you will set TWILIO_WHATSAPP_NUMBER on Render.",
            "Write down your personal WhatsApp number as CEO_WHATSAPP_NUMBER and your mobile as CEO_PHONE_NUMBER.",
            "Leave the webhook URL for later (Part C). Do not point it at a laptop tunnel if Render is already live.",
        ]
    )
    note(
        "Sandbox WhatsApp only works for phones that have joined the sandbox. Production WhatsApp Business requires Meta verification — follow Twilio’s WhatsApp getting-started guide when you outgrow the sandbox."
    )

    doc.add_heading("B4. SendGrid — outbound email (and optional inbound)", level=2)
    numbered(
        [
            "Open https://signup.sendgrid.com and create an account.",
            "Complete sender authentication: Settings → Sender Authentication. Prefer Domain Authentication for your company domain; Single Sender works for early tests.",
            "Settings → API Keys → Create API Key → Full Access or at least Mail Send. Copy the key (starts with SG.).",
            "Decide the From address (example: agent@yourdomain.com). You will set SENDGRID_FROM on Render to that verified address.",
            "Optional inbound mail to the agent: Settings → Inbound Parse → Add Host & URL. Hostname e.g. parse, domain yourdomain.com, Destination URL "
            + EMAIL_HOOK
            + ". Then add an MX record for that host pointing to mx.sendgrid.net (priority 10).",
        ]
    )

    doc.add_heading("B5. Microsoft Azure — so Chanakya can read mail, Teams, and calendar", level=2)
    doc.add_paragraph(
        "You need a Microsoft 365 tenant (company email) and an Azure administrator who can grant consent."
    )
    numbered(
        [
            "Sign in to https://portal.azure.com with an admin account for the tenant.",
            "Search for App registrations → New registration.",
            "Name it e.g. Lobster Console Graph. Supported account types: single tenant (this organization only) is typical. Register.",
            "On the app Overview page, copy Application (client) ID and Directory (tenant) ID.",
            "Certificates & secrets → New client secret → copy the Value immediately (this is the only time it is shown).",
            "API permissions → Add a permission → Microsoft Graph → Application permissions. Add what Chanakya needs, commonly: Mail.Read, Mail.ReadBasic.All (if used), User.Read.All, Calendars.Read, ChannelMessage.Read.All, Chat.Read.All.",
            "For automatic meeting minutes (Teams transcripts): also add OnlineMeetingTranscript.Read.All (and ensure OnlineMeetings.Read.All / related online-meeting read rights your tenant requires). Grant admin consent.",
            "Click Grant admin consent for your organization and wait until Status shows granted.",
            "You will paste Tenant ID, Client ID, and Client Secret into Lobster Console → company channel settings (Teams/Calendar/Email), not into GitHub.",
        ]
    )
    note(
        "Application permissions are powerful. Treat the client secret like a password. Rotate it on a schedule. "
        "Meeting minutes never dial into the call — they read the Teams transcript after the meeting ends (transcription must be on for that meeting)."
    )

    doc.add_heading("B6. Alpha Vantage — live stock quotes for StarkNavigator", level=2)
    numbered(
        [
            "Open https://www.alphavantage.co/support/#api-key.",
            "Enter your email / name as prompted and get a free API key.",
            "Copy the key. You will paste it in Console → StarkNavigator (preferred) or as ALPHA_VANTAGE_API_KEY on Render.",
        ]
    )

    doc.add_heading("B7. Render — always-on backend host", level=2)
    numbered(
        [
            "Open https://dashboard.render.com and sign up (Sign in with GitHub is easiest).",
            "Authorize Render to access the GitHub account that owns the strategic-advisor repository.",
            "You do not need to create the web service by hand yet — Part C uses the Blueprint (render.yaml).",
            "Confirm your Render workspace can create Web Services and attach a disk.",
        ]
    )

    doc.add_heading("B8. Vercel — Lobster Console website", level=2)
    numbered(
        [
            "Open https://vercel.com and sign up (GitHub login recommended).",
            "Authorize Vercel to read the same GitHub repository.",
            "You will import the project in Part C; no need to invent build settings beyond what the repo already contains.",
        ]
    )

    doc.add_heading("B9. DNS / Cloudflare — public hostname for the backend", level=2)
    numbered(
        [
            "Sign in to Cloudflare (or wherever your domain DNS is managed).",
            "You will create a CNAME (or equivalent) for webhook.yourdomain.com → your Render hostname after the first Render deploy.",
            "For this project the production host is webhook.lobstermoltys.com.",
            "If Cloudflare proxy (orange cloud) causes Error 1000 against Render’s Cloudflare-backed IPs, set the record to DNS only (grey cloud) and/or add the custom domain on Render first.",
        ]
    )

    doc.add_heading("B10. Optional accounts (only if you need the feature)", level=2)
    table(
        ["Service", "When you need it", "Where to sign up"],
        [
            ["Notion", "Store Chanakya meeting minutes after Teams transcripts", "https://www.notion.so/my-integrations"],
            ["Groq or OpenAI", "Transcribe WhatsApp voice notes (separate from Teams meeting minutes)", "https://console.groq.com or https://platform.openai.com"],
            ["Amadeus", "Henry live flight price monitor", "https://developers.amadeus.com"],
            ["Stripe", "Henry saved cards / charges", "https://dashboard.stripe.com"],
            ["Apify", "Advanced Beer Mule scraping", "https://apify.com"],
        ],
    )
    doc.add_heading("B10a. Notion — optional home for meeting minutes", level=2)
    numbered(
        [
            "Open https://www.notion.so/my-integrations and create an internal integration (e.g. Lobster Meeting Minutes).",
            "Copy the integration secret (starts with secret_ or ntn_). You can paste it in Console → Chanakya → Notion, or set NOTION_API_KEY on Render.",
            "In Notion, create a Meeting Minutes page (or a database). Open … → Connections / Add connections and invite your integration.",
            "Copy the parent page ID or database ID from the Notion URL (32-character id) into Console → Chanakya → Notion.",
            "Use Test Notion connection in the console before relying on automatic writes.",
        ]
    )
    note(
        "Notion never joins Teams calls. It only receives finished minutes after Chanakya reads the Graph transcript and Claude formats them."
    )

    doc.add_heading("B11. Secrets checklist (copy into a private note)", level=2)
    table(
        ["Secret name (Render env)", "Where you got it"],
        [
            ["ANTHROPIC_API_KEY", "Anthropic console"],
            ["TWILIO_ACCOUNT_SID", "Twilio console"],
            ["TWILIO_AUTH_TOKEN", "Twilio console"],
            ["TWILIO_PHONE_NUMBER", "Twilio phone number"],
            ["TWILIO_WHATSAPP_NUMBER", "Sandbox or production WhatsApp sender"],
            ["CEO_PHONE_NUMBER", "Your mobile"],
            ["CEO_WHATSAPP_NUMBER", "Your WhatsApp"],
            ["CEO_EMAIL", "Your work email"],
            ["SENDGRID_API_KEY", "SendGrid API Keys"],
            ["SENDGRID_FROM", "Verified sender address"],
            ["DASHBOARD_ACCESS_TOKEN", "You invent a long random string (32+ characters)"],
            ["BACKEND_URL", f"{WEBHOOK_HOST} (or temporary onrender.com URL)"],
            ["ALPHA_VANTAGE_API_KEY", "Alpha Vantage (or paste in console instead)"],
            ["NOTION_API_KEY", "Optional — Notion integration secret for meeting minutes"],
            ["GROQ_API_KEY / OPENAI_API_KEY", "Optional WhatsApp voice-note transcription"],
        ],
    )

    # -------- Part C --------
    doc.add_heading("Part C — Deploy to the cloud (follow this order)", level=1)
    doc.add_paragraph(
        "Do not skip steps. WhatsApp will not work until Render is Live, DNS points at Render, and Twilio’s webhook matches."
    )

    doc.add_heading("C1. Deploy the backend on Render (Blueprint)", level=2)
    numbered(
        [
            "Open https://dashboard.render.com/blueprints.",
            "Click New Blueprint Instance (wording may be “Apply” / “New”).",
            f"Connect repository {REPO} (or your fork). Select the branch you want (usually main).",
            "Render reads render.yaml. Confirm service name lobster-console-backend, Docker runtime, plan Standard (or equivalent always-on plan), health check path /health.",
            "Confirm a disk named agent-data mounts at /data (1 GB is typical). Config and agent state live here.",
            "Apply / create the Blueprint. Wait until the first deploy starts.",
            "Open the lobster-console-backend service → Environment.",
            "Set every secret from checklist B11 (values marked sync: false in render.yaml). Paste carefully; no quotes unless the value itself needs them.",
            f"Set BACKEND_URL to {WEBHOOK_HOST} once DNS exists. Until then, use the temporary https://YOUR-SERVICE.onrender.com URL from the Render service page.",
            f"Confirm FRONTEND_URL is {CONSOLE}.",
            "Save Environment. Trigger a Manual Deploy → Deploy latest commit if Render does not auto-redeploy after env changes.",
            "Wait until the service shows Live (not Build failed).",
            "Open the temporary https://YOUR-SERVICE.onrender.com/health in a browser. You want JSON with status: running.",
        ]
    )
    note(
        "Free sleeping tiers miss WhatsApp and cron. Use an always-on plan. Standard-class memory is what this project uses for large mailbox briefings."
    )

    doc.add_heading("C2. Point DNS at Render", level=2)
    numbered(
        [
            "On the Render service page, open Settings → Custom Domains (or Networking).",
            "Add custom domain webhook.lobstermoltys.com (or your hostname). Follow Render’s instructions for the CNAME target.",
            "In Cloudflare (or your DNS), create/update the CNAME: Host webhook → Target the hostname Render shows (often something.onrender.com).",
            "If you see Cloudflare Error 1000, set the record to DNS only (grey cloud) and ensure the custom domain is added on Render.",
            "Wait for DNS (often a few minutes). Then open "
            + HEALTH
            + " and confirm status: running.",
            "Stop any old laptop tunnel / cloudflared / local backend that used to serve the same hostname so only Render receives traffic.",
        ]
    )

    doc.add_heading("C3. Point Twilio WhatsApp at Render", level=2)
    numbered(
        [
            "Open https://console.twilio.com → Messaging → Settings → WhatsApp sandbox settings (or your WhatsApp sender configuration).",
            f"Set “When a message comes in” to a Webhook (HTTP POST): {WHATSAPP_HOOK}",
            "Save.",
            "From your phone (joined to the sandbox if testing), send: help",
            "You should get a reply listing commands. If not, see Part F.",
        ]
    )

    doc.add_heading("C4. Deploy Lobster Console on Vercel", level=2)
    numbered(
        [
            "Open https://vercel.com/dashboard → Add New… → Project.",
            f"Import {REPO}.",
            "Framework Preset should detect Vite. Leave Root Directory as the repo root unless you intentionally use a monorepo subfolder.",
            "Deploy. Wait until Ready.",
            f"Production URL for this project is {CONSOLE} (or the *.vercel.app URL Vercel assigns until you attach a custom domain).",
            "Optional: Project → Settings → Environment Variables → add VITE_BACKEND_URL="
            + WEBHOOK_HOST
            + " then Redeploy. The repo’s vercel.json already rewrites /api, /webhook, and /health to the public backend in many setups.",
            "Project → Settings → Deployment Protection → enable Vercel Authentication or Password Protection so strangers cannot open the console URL.",
        ]
    )

    doc.add_heading("C5. Unlock the console and lock the API", level=2)
    numbered(
        [
            "Confirm DASHBOARD_ACCESS_TOKEN is set on Render and the service was redeployed after setting it.",
            f"Open {CONSOLE}.",
            "When prompted, paste the same DASHBOARD_ACCESS_TOKEN to unlock the session.",
            f"Open {HEALTH} and confirm the payload indicates dashboard auth is required / locked as designed for your build.",
        ]
    )

    doc.add_heading("C6. Seed or restore config on the Render disk", level=2)
    numbered(
        [
            "First-time: use Lobster Console → General to enter contact info and companies, then Save. Files land on /data.",
            "Migrating from a laptop: copy backend/config.json and backend/companies-config.json onto the Render disk at /data (Render Shell, one-shot upload, or re-save everything from the UI).",
            "Do not commit those files with secrets into Git.",
        ]
    )

    doc.add_heading("C7. End-to-end proof (do not skip)", level=2)
    numbered(
        [
            "WhatsApp: help → you get a command menu.",
            "WhatsApp: cos → Chief of Staff health report.",
            "WhatsApp: brief → briefing starts (needs Azure/Graph configured).",
            "WhatsApp: meeting prep → prep for upcoming meetings (or a clear “no meetings” message).",
            f"Browser: {HEALTH} shows services for twilio / claude / email as expected.",
            "Console: open each agent tab you care about; Save once after edits.",
        ]
    )

    # -------- Part D --------
    doc.add_heading("Part D — Configure agents in Lobster Console", level=1)

    doc.add_heading("D1. General (everyone needs this)", level=2)
    numbered(
        [
            "Open Console → General.",
            "Enter Contact Information: admin/CEO name, email, WhatsApp number, phone number.",
            "Add each company you monitor. For Teams/Calendar/Email channels, paste Azure Tenant ID, App (client) ID, client secret, and the userPrincipalName (mailbox) Graph should use.",
            "Save. Wait for success confirmation.",
        ]
    )
    add_pic(
        ["01-general.jpg", "01-general.png", "00-console-landing.jpg"],
        6.2,
        "Figure D1 — Console → General (contact + companies)",
    )

    doc.add_heading("D2. Chief of Staff", level=2)
    doc.add_paragraph(
        "Configure health monitoring first, then capability improvement, then new-agent ideation. "
        "See section A2b for the full job description."
    )
    doc.add_heading("Health monitoring", level=3)
    numbered(
        [
            "Open Chief of Staff tab.",
            "Enable Chief of Staff monitoring. Choose health-check interval (e.g. 30 minutes; restart backend after changing interval so cron updates).",
            "Turn on WhatsApp alerts on new issues.",
            "Turn on Auto-remediate when safe (e.g. refresh stale channel cache).",
            "Click Run health check. Confirm overall OK / WARN with readable reasons — idle agents (e.g. Beer Mule with no hunts) should look sleeping, not like a fleet failure.",
        ]
    )
    doc.add_heading("Capability improvement (existing agents)", level=3)
    numbered(
        [
            "Under Capability improvement & new-agent ideation: leave continuous improvement on.",
            "Set improve interval (default 24 hours).",
            "Keep Use org signals and Web research on unless you want catalog-only proposals.",
            "Optional: Auto-apply safe config upgrades (high-priority config gaps only). Feature ideas stay recommendations.",
            "Leave WhatsApp and email digests on (both default on). Recommendations email the admin address.",
            "Click Run capability review once. Review Fleet upgrades; Dismiss ones you do not want.",
        ]
    )
    doc.add_heading("New-agent ideation (efficiency + market)", level=3)
    numbered(
        [
            "Leave Invent new + marketable agents on.",
            "Click Invent new agents for an ideation-only pass (or rely on the scheduled improve cycle, which also invents when ideation is on).",
            "Review New agents to build (you/company) vs Market / groundbreaking ideas (proposed name, problem, differentiator, GTM, build complexity).",
            "Dismiss ideas you skip. Building a proposed agent is a separate product decision — CoS does not auto-create code from the web.",
            "Prove WhatsApp: `cos invent` should return a short digest of new + market ideas with codes like B1, B2.",
            "Green-light: reply WhatsApp `BUILD B1` or `BUILD <name>`, or reply to the email digest the same way, or click Approve & build in Console. Config ideas apply immediately; new/market/feature ideas get a stored build brief (emailed + Console → Approved builds). CoS does not auto-push new agent code to git.",
        ]
    )
    add_pic(["02-chief-of-staff.jpg", "02-chief-of-staff.png"], 6.2, "Figure D2 — Console → Chief of Staff")

    doc.add_heading("D3. Chanakya", level=2)
    numbered(
        [
            "Enable Chanakya / briefings.",
            "Set morning and evening times (example 08:00 and 18:00 Eastern).",
            "Meeting prep: leave “Send full prep reminder automatically 15 minutes before each meeting” on. You get email + WhatsApp starting with Reminder: … starts at … ET, then Who / About / Prepare — never a bare one-liner. No phone call.",
            "Set meeting prep timezone (Windows-style name such as Eastern Standard Time).",
            "Meeting minutes: enable “Process meeting minutes automatically (every 30 min)”. Prefer “Only meetings I organized or accepted”. Optionally enable a short WhatsApp notice (full minutes stay in email).",
            "Set look-back hours (default 4) for how far back after a meeting ends Chanakya should hunt for a Teams transcript.",
            "Optional Notion: enable Write minutes to Notion, paste integration token + parent page or database ID, then Test Notion connection.",
            "Confirm Azure includes OnlineMeetingTranscript.Read.All with admin consent, and that Teams transcription is enabled on the meetings you care about.",
            "Configure monitoring / quiet hours (voice quiet hours commonly 22:00–05:00 Eastern).",
            "Save. Prove prep with Console “Send meeting prep now” or WhatsApp meeting prep. Prove minutes with “Process meeting minutes now” after a transcribed Teams meeting ends.",
        ]
    )
    add_pic(["03-chanakya.jpg", "03-chanakya.png"], 6.2, "Figure D3 — Console → Chanakya (briefings)")
    add_pic(
        ["03b-chanakya-meeting-prep.jpg", "03b-chanakya-meeting-prep.png"],
        6.2,
        "Figure D4 — Chanakya meeting prep Reminder settings",
    )
    add_pic(
        ["03c-chanakya-meeting-minutes.jpg", "03c-chanakya-meeting-minutes.png"],
        6.2,
        "Figure D5 — Chanakya meeting minutes + Notion",
    )

    doc.add_heading("D4. Henry", level=2)
    numbered(
        [
            "Enable Henry.",
            "Set travel preferences and reminder options.",
            "Optional: add Amadeus keys for live flight price monitoring; optional Stripe for payment methods.",
            "Create a test trip or reminder and confirm WhatsApp/email behavior.",
        ]
    )
    add_pic(["04-henry.jpg", "04-henry.png"], 6.2, "Figure D6 — Console → Henry")

    doc.add_heading("D5. StarkNavigator", level=2)
    numbered(
        [
            "Enable StarkNavigator.",
            "Paste Alpha Vantage API key and Save (or set ALPHA_VANTAGE_API_KEY on Render and redeploy).",
            f"Refresh {HEALTH} until services.alphaVantage is true (not mock-only).",
            "Add symbols and investment criteria. Enable morning digest if desired. Run Get recommendations now once.",
        ]
    )
    add_pic(["06-stark-navigator.jpg", "06-stark-navigator.png"], 6.2, "Figure D7 — Console → StarkNavigator")

    doc.add_heading("D6. Beer Mule", level=2)
    numbered(
        [
            "Enable only if you use hunts.",
            "Create a hunt with the beer/release name and polling settings.",
            "Optional Apify token if you use advanced actors.",
            "Idle with no hunts shows as sleeping in Chief of Staff — that is normal.",
        ]
    )
    add_pic(["05-beer-mule.jpg", "05-beer-mule.png"], 6.2, "Figure D8 — Console → Beer Mule")

    doc.add_heading("D7. Kandidly", level=2)
    numbered(
        [
            "Enable Kandidly.",
            "Save at least one job description and one candidate (or use WhatsApp Screen … for …).",
            "Confirm a report email arrives when you run a screen.",
        ]
    )
    add_pic(["07-kandidly.jpg", "07-kandidly.png"], 6.2, "Figure D9 — Console → Kandidly")

    # -------- Part E --------
    doc.add_heading("Part E — Everyday use & sample messages", level=1)
    doc.add_heading("E1. WhatsApp cheat sheet", level=2)
    table(
        ["You type", "Result"],
        [
            ["help", "Command menu"],
            ["brief / briefing", "Company briefing now"],
            ["meeting prep / prep", "Upcoming meeting reminder cards (attendees, purpose, prep notes)"],
            ["cos", "Chief of Staff health report"],
            ["cos fix", "Health check + safe repairs"],
            ["cos improve / improve agents", "Capability review + new-agent / market ideas"],
            ["cos invent / new agents", "Invent efficiency agents + groundbreaking market agents"],
            ["BUILD B1 / BUILD <name> / approve <name>", "Approve an idea → apply config or create build brief"],
            ["critical / urgent", "Urgent items"],
            ["call", "Phone call with a spoken summary"],
            ["Track beer …", "Beer Mule hunt"],
            ["Screen … for …", "Kandidly short screen"],
        ],
    )

    doc.add_heading("E2. Console habits", level=2)
    bullets(
        [
            "Unlock once per browser session with DASHBOARD_ACCESS_TOKEN.",
            "After changing Render env vars, wait for Live, then re-check /health.",
            "After pushing code to main, Render auto-deploys when autoDeploy is on; Vercel redeploys the UI.",
            "Never run laptop tunnel + Render against the same Twilio webhook at the same time.",
        ]
    )

    doc.add_heading("E3. Sample messages (what you receive, and where)", level=2)
    doc.add_paragraph(
        "These are representative samples. Exact wording varies with your live data. "
        "Each figure caption lists the delivery channel(s)."
    )

    doc.add_heading("Chief of Staff → WhatsApp", level=3)
    bullets(
        [
            "Health: WhatsApp `cos` / `cos fix`, or scheduled health cycle (~30 min).",
            "Capability improvements: WhatsApp `cos improve`, Console → Run capability review, or scheduled improve cycle (default every 24h). Digests can list fleet upgrades, applied safe config changes, new internal agents, and market ideas.",
            "New / market agents: WhatsApp `cos invent` / `new agents`, or Console → Invent new agents.",
            "Channel: WhatsApp + email to the CEO/admin contact. Scheduled improve runs every 24 hours by default; digests send at most about once every 20 hours per channel.",
            "Sample health card below; invent/improve digests follow the same WhatsApp thread with sections for Fleet upgrades, New agents, and Market ideas.",
        ]
    )
    add_pic(["sample-cos-whatsapp.jpg", "sample-cos-whatsapp.png"], 5.7, "Figure E1 — Sample Chief of Staff WhatsApp")

    doc.add_heading("Chanakya — morning briefing → WhatsApp + Email", level=3)
    bullets(["Trigger: ~8:00 AM ET, or WhatsApp `brief`.", "Channels: WhatsApp + Email."])
    add_pic(
        ["sample-chanakya-brief-whatsapp.jpg", "sample-chanakya-brief-whatsapp.png"],
        5.7,
        "Figure E2 — Sample morning briefing WhatsApp",
    )

    doc.add_heading("Chanakya — meeting prep Reminder → WhatsApp + Email", level=3)
    bullets(
        [
            "Trigger: ~15 minutes before a calendar meeting (or Console / WhatsApp `meeting prep`).",
            "Channels: WhatsApp + Email. No phone call.",
            "Must include Who / About / Prepare under the Reminder line.",
        ]
    )
    add_pic(
        ["sample-chanakya-meeting-prep-whatsapp.jpg", "sample-chanakya-meeting-prep-whatsapp.png"],
        5.7,
        "Figure E3 — Sample meeting prep WhatsApp Reminder",
    )
    add_pic(
        ["sample-chanakya-meeting-prep-email.jpg", "sample-chanakya-meeting-prep-email.png"],
        5.7,
        "Figure E4 — Sample meeting prep email",
    )

    doc.add_heading("Chanakya — meeting minutes → Email (+ WhatsApp notice, optional Notion)", level=3)
    bullets(
        [
            "Trigger: after accepted Teams meetings; cron ~every 30 min.",
            "Source: Teams transcript via Graph (no dial-in).",
            "Channels: Email full minutes; optional short WhatsApp; optional Notion.",
        ]
    )
    add_pic(
        ["sample-chanakya-meeting-minutes-email.jpg", "sample-chanakya-meeting-minutes-email.png"],
        5.7,
        "Figure E5 — Sample meeting minutes email",
    )

    doc.add_heading("Henry → WhatsApp + Email (+ phone for reminders)", level=3)
    bullets(
        [
            "Reservation-window / price alerts → WhatsApp + Email.",
            "Saved travel/restaurant/appointment reminders → optional voice call.",
        ]
    )
    add_pic(["sample-henry-whatsapp.jpg", "sample-henry-whatsapp.png"], 5.7, "Figure E6 — Sample Henry WhatsApp")

    doc.add_heading("StarkNavigator → WhatsApp + Email", level=3)
    bullets(["Hot buy alerts immediately; morning digest on schedule."])
    add_pic(["sample-stark-whatsapp.jpg", "sample-stark-whatsapp.png"], 5.7, "Figure E7 — Sample StarkNavigator WhatsApp")

    doc.add_heading("Beer Mule → WhatsApp", level=3)
    bullets(["Hunt spotted alerts to WhatsApp; details also in Console."])
    add_pic(
        ["sample-beer-mule-whatsapp.jpg", "sample-beer-mule-whatsapp.png"],
        5.7,
        "Figure E8 — Sample Beer Mule WhatsApp",
    )

    doc.add_heading("Kandidly → WhatsApp + Email", level=3)
    bullets(["WhatsApp: short score summary. Email: full screening report."])
    add_pic(
        ["sample-kandidly-whatsapp.jpg", "sample-kandidly-whatsapp.png"],
        5.7,
        "Figure E9 — Sample Kandidly WhatsApp",
    )

    # -------- Part F --------
    doc.add_heading("Part F — Troubleshooting", level=1)
    table(
        ["Symptom", "What to check first"],
        [
            [
                "No WhatsApp reply",
                "Render Live? Webhook exact URL? Only one backend? Phone joined sandbox / authorized in General?",
            ],
            [
                "Cannot unlock console",
                "Token on Render matches what you type? Redeployed after setting token? Vercel Deployment Protection login separate from dashboard token?",
            ],
            [
                "Empty briefing / no Graph data",
                "Azure app permissions + admin consent? Company credentials saved? userPrincipalName correct?",
            ],
            [
                "Stark shows mock data",
                "Alpha Vantage key saved? /health services.alphaVantage true?",
            ],
            [
                "Meeting reminder is only “Reminder: … starts at …”",
                "Confirm Render deployed a build with meeting-reminder-full-prep. Email/WhatsApp must include Who / About / Prepare under the Reminder line. Calendar/Azure configured? Meeting prep not turned off?",
            ],
            [
                "No meeting minutes after a Teams call",
                "Meeting transcription on in Teams? OnlineMeetingTranscript.Read.All granted? Minutes toggle on? Meeting organized/accepted if that filter is on? Wait for look-back window / “Process meeting minutes now”.",
            ],
            [
                "Notion not receiving minutes",
                "Integration invited to the page/database? Token + parent ID saved? Test Notion connection green? Minutes email still works without Notion.",
            ],
            [
                "Cloudflare Error 1000 on webhook host",
                "Custom domain added on Render? DNS-only CNAME? Remove conflicting A records.",
            ],
            [
                "Render exit 139 / out of memory",
                "Plan too small for mailbox scan size; use Standard-class memory for large tenants.",
            ],
        ],
    )

    # -------- Part G --------
    doc.add_heading("Part G — Glossary and links", level=1)
    table(
        ["Term", "Meaning"],
        [
            ["Backend", "Always-on program on Render"],
            ["Console / frontend", "Website on Vercel"],
            ["API key", "Secret password for a cloud service"],
            ["Webhook", "HTTPS address Twilio (or SendGrid) calls when a message arrives"],
            ["Deploy", "Publish a new version to the cloud"],
            ["Graph", "Microsoft API for mail, Teams, calendar, and meeting transcripts"],
            ["Meeting prep reminder", "Email + WhatsApp ~15 min before a meeting with attendees, purpose, and prep notes"],
            ["Meeting minutes", "Claude-formatted summary from a Teams transcript after the meeting ends"],
            ["/data disk", "Persistent storage on Render for config and agent state"],
        ],
    )
    table(
        ["What", "URL"],
        [
            ["Lobster Console", CONSOLE],
            ["Backend health", HEALTH],
            ["WhatsApp webhook", WHATSAPP_HOOK],
            ["Email webhook", EMAIL_HOOK],
            ["Render dashboard", "https://dashboard.render.com"],
            ["Vercel dashboard", "https://vercel.com/dashboard"],
            ["Twilio console", "https://console.twilio.com"],
            ["Anthropic console", "https://console.anthropic.com"],
            ["Azure portal", "https://portal.azure.com"],
            ["Notion integrations", "https://www.notion.so/my-integrations"],
            ["SendGrid", "https://app.sendgrid.com"],
            ["Alpha Vantage key", "https://www.alphavantage.co/support/#api-key"],
            ["GitHub repo", f"https://github.com/{REPO}"],
        ],
    )

    doc.add_heading("Closing", level=1)
    doc.add_paragraph(
        "Remember the pattern: create accounts → deploy Render → point DNS → point Twilio → deploy and protect Vercel → "
        "unlock console → configure General + agents → prove with help / cos / brief. "
        "When something fails, start with /health and whether only one backend owns the webhook."
    )
    return doc


def write_markdown_mirror() -> str:
    """Short pointer markdown so the repo has a readable companion to the Word file."""
    return f"""# Lobster Console — Agents & Cloud Deployment Guide

**Canonical file:** [Lobster-Console-Agents-Cloud-Deployment-Guide.docx](./Lobster-Console-Agents-Cloud-Deployment-Guide.docx)

Single Word guide for non-technical operators (create, deploy, configure, and operate):

- What each agent does + **where messages go** (WhatsApp / Email / Phone / Notion)
- **Chief of Staff** full job: health/remediations, continuous capability improvement, invent new efficiency + marketable agents (`cos` / `cos improve` / `cos invent`)
- **Console UI screenshots** for every agent tab (including Chanakya meeting prep + minutes)
- **Sample WhatsApp and email messages** for each agent
- Detailed create-account steps and ordered cloud deploy
- Troubleshooting

This edition **does not include cost estimates**. Check each vendor’s pricing page when choosing plans.

Optional deep-dive (meetings only): [Chanakya-Meeting-Prep-and-Minutes.md](./Chanakya-Meeting-Prep-and-Minutes.md)

Production console: {CONSOLE}  
Backend health: {HEALTH}

Rebuild the `.docx` (requires images under `docs/images/doc-ready/`):

```bash
python3 docs/_generate_sample_message_graphics.py   # optional: refresh sample cards
python3 docs/_build_agents_cloud_guide.py
```
"""


def main():
    doc = build_doc()
    os.makedirs("/opt/cursor/artifacts", exist_ok=True)
    doc.save(OUT_REPO)
    doc.save(OUT_ART)
    with open(OUT_MD, "w", encoding="utf-8") as f:
        f.write(write_markdown_mirror())
    print(OUT_REPO, os.path.getsize(OUT_REPO))
    print(OUT_ART, os.path.getsize(OUT_ART))
    print(OUT_MD)


if __name__ == "__main__":
    main()
