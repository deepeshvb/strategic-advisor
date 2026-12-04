# Lobster Console — Agents & Cloud Deployment Guide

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

Production console: https://strategic-advisor.vercel.app  
Backend health: https://webhook.lobstermoltys.com/health

Rebuild the `.docx` (requires images under `docs/images/doc-ready/`):

```bash
python3 docs/_generate_sample_message_graphics.py   # optional: refresh sample cards
python3 docs/_build_agents_cloud_guide.py
```
