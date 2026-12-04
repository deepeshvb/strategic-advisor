#!/usr/bin/env python3
"""Build visual operators Word guide with console screenshots + sample messages."""
from __future__ import annotations

import os
from docx import Document
from docx.shared import Inches, Pt, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml.ns import qn

HERE = os.path.dirname(__file__)
IMG = os.path.join(HERE, "images", "doc-ready")
OUT_REPO = os.path.join(HERE, "Lobster-Console-Visual-Operators-Guide.docx")
OUT_ART = "/opt/cursor/artifacts/Lobster-Console-Visual-Operators-Guide.docx"
OUT_MD = os.path.join(HERE, "Lobster-Console-Visual-Operators-Guide.md")
CONSOLE = "https://strategic-advisor.vercel.app"
HEALTH = "https://webhook.lobstermoltys.com/health"


def img_path(*names: str) -> str | None:
    for n in names:
        p = os.path.join(IMG, n)
        if os.path.exists(p):
            return p
    return None


def build() -> Document:
    doc = Document()
    for section in doc.sections:
        section.top_margin = Inches(0.7)
        section.bottom_margin = Inches(0.7)
        section.left_margin = Inches(0.85)
        section.right_margin = Inches(0.85)

    styles = doc.styles
    normal = styles["Normal"]
    normal.font.name = "Calibri"
    normal.font.size = Pt(11)
    normal._element.rPr.rFonts.set(qn("w:eastAsia"), "Calibri")
    for style_name, size, color in (
        ("Title", 22, "1A365D"),
        ("Heading 1", 15, "1A365D"),
        ("Heading 2", 12, "2C5282"),
        ("Heading 3", 11, "2D3748"),
    ):
        st = styles[style_name]
        st.font.name = "Calibri"
        st.font.size = Pt(size)
        st.font.bold = True
        st.font.color.rgb = RGBColor.from_string(color)

    def bullets(items):
        for item in items:
            doc.add_paragraph(item, style="List Bullet")

    def caption(text: str):
        p = doc.add_paragraph()
        run = p.add_run(text)
        run.italic = True
        run.font.size = Pt(9)
        run.font.color.rgb = RGBColor.from_string("4A5568")
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER

    def add_pic(names, width=6.2, cap: str | None = None):
        path = img_path(*names) if isinstance(names, (list, tuple)) else img_path(names)
        if not path:
            doc.add_paragraph(f"[Image missing: {names}]")
            return
        doc.add_picture(path, width=Inches(width))
        if cap:
            caption(cap)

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

    # Title
    doc.add_heading("Lobster Console — Visual Operators Guide", level=0)
    meta = doc.add_paragraph()
    meta.add_run("Last updated: ").bold = True
    meta.add_run("December 4, 2026 (America/New_York)\n")
    meta.add_run("Console: ").bold = True
    meta.add_run(f"{CONSOLE}\n")
    meta.add_run("Backend health: ").bold = True
    meta.add_run(HEALTH)
    doc.add_paragraph(
        "Screenshots of the Lobster Console configuration UI, plus sample WhatsApp and email messages "
        "each agent sends and where they go. Use this with the create/deploy guide when setting up or training operators."
    )

    doc.add_heading("1. Where messages go (at a glance)", level=1)
    add_pic(["00-agent-channel-map.jpg", "00-agent-channel-map.png"], 6.3, "Figure 1 — Agent → channel map")
    table(
        ["Agent", "Typical messages", "WhatsApp", "Email", "Phone", "Other"],
        [
            ["Chief of Staff", "Health OK/WARN reports, remediations", "Yes", "—", "—", "Console"],
            ["Chanakya", "Morning/evening brief; meeting prep Reminder; meeting minutes; urgent", "Yes", "Yes", "No (prep)", "Notion (optional minutes)"],
            ["Henry", "Trip plans, reservation-window alerts, price alerts, appointment reminders", "Yes", "Yes", "Yes (reminders)", "—"],
            ["StarkNavigator", "Morning digest, hot-buy alerts", "Yes", "Yes", "—", "—"],
            ["Beer Mule", "Hunt spotted alerts", "Yes", "—", "—", "Console"],
            ["Kandidly", "Screening summary + full report", "Yes (summary)", "Yes (full)", "—", "—"],
        ],
    )

    doc.add_heading("2. Console UI — tabs", level=1)
    doc.add_paragraph(
        "Open Lobster Console, unlock with your dashboard token if prompted, then use the top tabs. "
        "Contact email / WhatsApp / phone in General are shared by every agent."
    )
    add_pic(["00-console-landing.jpg", "00-console-landing.png", "01-general.jpg"], 6.3, "Figure 2 — General tab (contact + companies)")
    add_pic(["02-chief-of-staff.jpg", "02-chief-of-staff.png"], 6.3, "Figure 3 — Chief of Staff tab")
    add_pic(["03-chanakya.jpg", "03-chanakya.png"], 6.3, "Figure 4 — Chanakya tab (briefings + monitoring)")
    add_pic(["03b-chanakya-meeting-prep.jpg", "03b-chanakya-meeting-prep.png"], 6.3, "Figure 5 — Chanakya meeting prep controls")
    add_pic(["03c-chanakya-meeting-minutes.jpg", "03c-chanakya-meeting-minutes.png"], 6.3, "Figure 6 — Chanakya meeting minutes + Notion")
    add_pic(["04-henry.jpg", "04-henry.png"], 6.3, "Figure 7 — Henry (travel) tab")
    add_pic(["05-beer-mule.jpg", "05-beer-mule.png"], 6.3, "Figure 8 — Beer Mule tab")
    add_pic(["06-stark-navigator.jpg", "06-stark-navigator.png"], 6.3, "Figure 9 — StarkNavigator tab")
    add_pic(["07-kandidly.jpg", "07-kandidly.png"], 6.3, "Figure 10 — Kandidly tab")

    doc.add_heading("3. Sample messages by agent", level=1)

    doc.add_heading("3.1 Chief of Staff → WhatsApp", level=2)
    bullets(["Trigger: WhatsApp `cos` / `cos fix`, or scheduled health cycle.", "Channel: WhatsApp to CEO contact."])
    add_pic(["sample-cos-whatsapp.jpg", "sample-cos-whatsapp.png"], 5.8, "Figure 11 — Sample Chief of Staff WhatsApp")

    doc.add_heading("3.2 Chanakya — morning briefing → WhatsApp + Email", level=2)
    bullets(["Trigger: ~8:00 AM ET schedule, or WhatsApp `brief`.", "Channels: WhatsApp + Email."])
    add_pic(["sample-chanakya-brief-whatsapp.jpg", "sample-chanakya-brief-whatsapp.png"], 5.8, "Figure 12 — Sample morning briefing WhatsApp")

    doc.add_heading("3.3 Chanakya — meeting prep Reminder → WhatsApp + Email", level=2)
    bullets(
        [
            "Trigger: ~15 minutes before a calendar meeting (or Console / WhatsApp `meeting prep`).",
            "Channels: WhatsApp + Email. No phone call.",
            "Must include Who / About / Prepare — not a bare “starts at” line.",
        ]
    )
    add_pic(["sample-chanakya-meeting-prep-whatsapp.jpg", "sample-chanakya-meeting-prep-whatsapp.png"], 5.8, "Figure 13 — Sample meeting prep WhatsApp")
    add_pic(["sample-chanakya-meeting-prep-email.jpg", "sample-chanakya-meeting-prep-email.png"], 5.8, "Figure 14 — Sample meeting prep email")

    doc.add_heading("3.4 Chanakya — meeting minutes → Email (+ WhatsApp notice, optional Notion)", level=2)
    bullets(
        [
            "Trigger: after accepted Teams meetings end; cron ~every 30 min.",
            "Source: Teams transcript via Graph (no dial-in).",
            "Channels: Email full minutes; optional short WhatsApp; optional Notion page/database.",
        ]
    )
    add_pic(["sample-chanakya-meeting-minutes-email.jpg", "sample-chanakya-meeting-minutes-email.png"], 5.8, "Figure 15 — Sample meeting minutes email")

    doc.add_heading("3.5 Henry → WhatsApp + Email (+ phone for reminders)", level=2)
    bullets(
        [
            "Reservation window open / price alerts → WhatsApp + Email.",
            "Saved travel/restaurant/appointment reminders → optional voice call.",
        ]
    )
    add_pic(["sample-henry-whatsapp.jpg", "sample-henry-whatsapp.png"], 5.8, "Figure 16 — Sample Henry WhatsApp")

    doc.add_heading("3.6 StarkNavigator → WhatsApp + Email", level=2)
    bullets(["Hot buy alerts immediately; morning digest on schedule."])
    add_pic(["sample-stark-whatsapp.jpg", "sample-stark-whatsapp.png"], 5.8, "Figure 17 — Sample StarkNavigator WhatsApp")

    doc.add_heading("3.7 Beer Mule → WhatsApp", level=2)
    bullets(["Hunt spotted alerts to WhatsApp; details also in Console."])
    add_pic(["sample-beer-mule-whatsapp.jpg", "sample-beer-mule-whatsapp.png"], 5.8, "Figure 18 — Sample Beer Mule WhatsApp")

    doc.add_heading("3.8 Kandidly → WhatsApp + Email", level=2)
    bullets(["WhatsApp: short score summary. Email: full screening report."])
    add_pic(["sample-kandidly-whatsapp.jpg", "sample-kandidly-whatsapp.png"], 5.8, "Figure 19 — Sample Kandidly WhatsApp")

    doc.add_heading("4. Related documents", level=1)
    bullets(
        [
            "Lobster-Console-Agents-Cloud-Deployment-Guide.docx — create accounts & deploy",
            "Chanakya-Meeting-Prep-and-Minutes.docx — deep dive on prep + minutes",
            "SECURITY.md — schedule + security notes",
        ]
    )
    doc.add_paragraph(
        "Rebuild screenshots: node docs/_capture_console_screenshots.mjs (with Vite + stub/backend). "
        "Rebuild sample graphics: python3 docs/_generate_sample_message_graphics.py. "
        "Rebuild this Word file: python3 docs/_build_visual_operators_guide.py."
    )
    return doc


def write_md():
    return f"""# Lobster Console — Visual Operators Guide

**Canonical file:** [Lobster-Console-Visual-Operators-Guide.docx](./Lobster-Console-Visual-Operators-Guide.docx)

Visual Word guide with:

- Console configuration screenshots (General, Chief of Staff, Chanakya, Henry, Beer Mule, StarkNavigator, Kandidly)
- Chanakya meeting prep + minutes UI crops
- Sample WhatsApp / email message graphics and delivery channels for each agent

Production console: {CONSOLE}  
Backend health: {HEALTH}

```bash
python3 docs/_generate_sample_message_graphics.py
# optional live UI shots:
# node docs/_capture_console_screenshots.mjs
python3 docs/_build_visual_operators_guide.py
```
"""


def main():
    doc = build()
    os.makedirs("/opt/cursor/artifacts", exist_ok=True)
    doc.save(OUT_REPO)
    doc.save(OUT_ART)
    with open(OUT_MD, "w", encoding="utf-8") as f:
        f.write(write_md())
    # also zip for easy download
    import zipfile
    zpath = "/opt/cursor/artifacts/Lobster-Console-Visual-Docs.zip"
    with zipfile.ZipFile(zpath, "w", zipfile.ZIP_DEFLATED) as z:
        z.write(OUT_REPO, os.path.basename(OUT_REPO))
        meetings = os.path.join(HERE, "Chanakya-Meeting-Prep-and-Minutes.docx")
        cloud = os.path.join(HERE, "Lobster-Console-Agents-Cloud-Deployment-Guide.docx")
        if os.path.exists(meetings):
            z.write(meetings, os.path.basename(meetings))
        if os.path.exists(cloud):
            z.write(cloud, os.path.basename(cloud))
    print(OUT_REPO, os.path.getsize(OUT_REPO))
    print(OUT_ART, os.path.getsize(OUT_ART))
    print(zpath, os.path.getsize(zpath))


if __name__ == "__main__":
    main()
