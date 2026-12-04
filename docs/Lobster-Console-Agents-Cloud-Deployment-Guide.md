# Lobster Console — Agents & Cloud Deployment Guide

**Canonical file:** [Lobster-Console-Agents-Cloud-Deployment-Guide.docx](./Lobster-Console-Agents-Cloud-Deployment-Guide.docx)

Plain-language Word guide for non-technical operators:

- What each agent does (including Chanakya meeting prep reminders and Teams transcript minutes)
- **Detailed create-account steps** (GitHub, Anthropic, Twilio, SendGrid, Azure, Notion, Alpha Vantage, Render, Vercel, DNS)
- **Ordered cloud deploy** (Render Blueprint → DNS → Twilio webhook → Vercel → unlock → prove)
- Per-agent console configuration (prep reminders, meeting minutes, optional Notion)
- Everyday WhatsApp commands and troubleshooting

This edition **does not include cost estimates**. Check each vendor’s pricing page when choosing plans.

Also see:

- [Chanakya-Meeting-Prep-and-Minutes.md](./Chanakya-Meeting-Prep-and-Minutes.md) — meeting prep + minutes
- [Lobster-Console-Visual-Operators-Guide.docx](./Lobster-Console-Visual-Operators-Guide.docx) — screenshots + sample messages

Production console: https://strategic-advisor.vercel.app  
Backend health: https://webhook.lobstermoltys.com/health

Rebuild the `.docx` with:

```bash
python3 docs/_build_agents_cloud_guide.py
```
