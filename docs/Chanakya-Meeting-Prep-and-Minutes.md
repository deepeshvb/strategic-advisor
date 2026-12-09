# Chanakya — Meeting Prep Reminders & Meeting Minutes

**Last updated:** December 4, 2026 (America/New_York)  
**Console:** https://strategic-advisor.vercel.app  
**Backend health:** https://webhook.lobstermoltys.com/health

This guide covers the two Chanakya meeting flows:

1. **Before the meeting** — full prep reminder (email + WhatsApp)
2. **After the meeting** — Teams transcript → Claude minutes → email (+ optional WhatsApp notice + optional Notion)

---

## 1. Meeting prep reminder (~15 minutes before)

### What you get

Automatic email and WhatsApp that **start** with a clear Reminder line, then always continue with prep — not a bare one-liner.

Example shape:

```text
Reminder: OM Team Huddle starts at 11:30 AM ET.
When: 11:30 AM ET – 12:00 PM ET
Where: Online / Teams
Who: Org: … · attendees…
About: …
Prepare:
• …
Aware: …
Full detail emailed.
```

Email includes the same Reminder headline plus the full structured brief (purpose, participants, prepare / bring, be aware of, talking points) and source calendar / related-email facts.

**No phone call** for meeting prep.

### How to turn it on

1. Open Lobster Console → **Chanakya** (Strategic Advisor / Daily Briefings).
2. Leave **Send full prep reminder automatically 15 minutes before each meeting** checked (on unless you explicitly turn it off).
3. Set **Calendar timezone** (e.g. `Eastern Standard Time`).
4. Confirm **General → Contact Information** has your email and WhatsApp.
5. Confirm company **Azure / Calendar** credentials are saved (same as briefings).
6. **Save**.

### On demand

- Console: **Send meeting prep now** (next ~24 hours).
- WhatsApp: `meeting prep` or `prep`.

### What “good” looks like

| Channel | Expect |
| --- | --- |
| WhatsApp | Reminder line + Who / About / Prepare |
| Email | Subject like `Chanakya – Reminder: … starts at …` with full HTML prep |

If you only see `Reminder: … starts at … ET.` with nothing under it, Render is likely on an old build — check `/api/debug/version` for `meeting-reminder-full-prep` (or newer) after deploy.

---

## 2. Meeting minutes (Teams transcript → Claude)

### What you get

After an accepted calendar meeting ends, Chanakya:

1. Finds the meeting on your calendar (look-back window).
2. Pulls the **Teams transcript** from Microsoft Graph — **you do not dial in or join**.
3. Asks Claude to format minutes with:
   - Purpose
   - Attendees
   - Items discussed
   - Action items
4. **Emails** the minutes to your Contact address.
5. Optionally sends a **short WhatsApp notice** (full minutes stay in email).
6. Optionally writes the same minutes into **Notion**.

Cron checks about **every 30 minutes**.

### Requirements

| Requirement | Why |
| --- | --- |
| Teams **transcription enabled** on the meeting | Graph has no transcript without it |
| Azure app permission **`OnlineMeetingTranscript.Read.All`** (+ admin consent) | Lets Chanakya read transcripts |
| Calendar / Teams Azure credentials in Console | Same Graph app as briefings |
| `ANTHROPIC_API_KEY` on Render | Claude formats minutes via API (not a browser login to claude.ai) |
| Contact email configured | Delivery target |

### How to turn it on

1. Console → **Chanakya** → **Meeting minutes**.
2. Enable **Process meeting minutes automatically (every 30 min)**.
3. Prefer **Only meetings I organized or accepted**.
4. Optionally enable **Also send a short WhatsApp notice**.
5. Set **Look back (hours)** (default `4`).
6. **Save**.
7. After a transcribed meeting ends, wait for the next cycle or click **Process meeting minutes now**.

### Optional Notion

1. Create an internal integration at https://www.notion.so/my-integrations.
2. Share your Meeting Minutes **page** or **database** with that integration.
3. In Console → Chanakya → Notion:
   - Enable **Write minutes to Notion**
   - Paste integration token (or set `NOTION_API_KEY` on Render)
   - Paste parent **page ID** and/or **database ID**
4. Click **Test Notion connection**, then **Save**.

Notion never joins the call; it only stores finished minutes.

---

## 3. Azure permissions checklist (meetings)

Common Graph **application** permissions for Chanakya:

- Mail / Users / Calendar / Teams chat as already used for briefings
- **`OnlineMeetingTranscript.Read.All`** for minutes
- Related online-meeting read rights your tenant requires (ask IT for least privilege)

Always **Grant admin consent** after adding permissions.

---

## 4. Quick troubleshooting

| Symptom | Check |
| --- | --- |
| Bare “Reminder: … starts at …” only | If From **Strategic AI Advisor** → old deploy / thin prep. If From **yourself** → not Chanakya; enable **Auto-delete From-you one-liner Reminder emails** (Mail.ReadWrite), run **Install inbox rule** (MailboxSettings.ReadWrite), and **Diagnose From-you Reminder emails**. Leave Outlook pop-up suppress off if you want laptop reminders. Phone buzz without “Strategic AI Advisor” = Outlook/Teams phone calendar alerts — silence those on the phone. |
| No prep at all | Contact email/WhatsApp? Azure calendar UPN? Toggle not off? |
| No minutes | Teams transcription on? `OnlineMeetingTranscript.Read.All`? Accepted filter? Look-back hours? |
| Notion empty | Integration invited to page/DB? Token + parent ID? Test connection? Email minutes may still work. |

---

## 5. Related docs

- [Lobster-Console-Agents-Cloud-Deployment-Guide.docx](./Lobster-Console-Agents-Cloud-Deployment-Guide.docx) — full create & deploy guide
- [SECURITY.md](./SECURITY.md) — Chanakya schedule and security notes

Rebuild the full Word deployment guide:

```bash
python3 docs/_build_agents_cloud_guide.py
```

Build this meetings guide as Word:

```bash
python3 docs/_build_chanakya_meetings_guide.py
```

---

## Visual guide

Console screenshots and sample WhatsApp/email graphics for every agent (including Chanakya) are in the main deployment guide:

**[Lobster-Console-Agents-Cloud-Deployment-Guide.docx](./Lobster-Console-Agents-Cloud-Deployment-Guide.docx)** (Parts A, D, and E).
