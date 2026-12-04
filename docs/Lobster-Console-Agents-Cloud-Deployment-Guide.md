# Lobster Console — Agents & Cloud Deployment Guide

**Canonical file:** [Lobster-Console-Agents-Cloud-Deployment-Guide.docx](./Lobster-Console-Agents-Cloud-Deployment-Guide.docx)

Plain-language Word guide for non-technical operators:

- What each agent does
- **Detailed create-account steps** (GitHub, Anthropic, Twilio, SendGrid, Azure, Alpha Vantage, Render, Vercel, DNS)
- **Ordered cloud deploy** (Render Blueprint → DNS → Twilio webhook → Vercel → unlock → prove)
- Per-agent console configuration
- Everyday WhatsApp commands and troubleshooting

This edition **does not include cost estimates**. Check each vendor’s pricing page when choosing plans.

Production console: https://strategic-advisor.vercel.app  
Backend health: https://webhook.lobstermoltys.com/health

Rebuild the `.docx` with:

```bash
python3 docs/_build_agents_cloud_guide.py
```
