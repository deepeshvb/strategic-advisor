#!/usr/bin/env python3
"""Build Chanakya-Meeting-Prep-and-Minutes.docx from the markdown companion."""
from __future__ import annotations

import os
from docx import Document
from docx.shared import Inches, Pt, RGBColor
from docx.oxml.ns import qn

OUT_REPO = os.path.join(os.path.dirname(__file__), "Chanakya-Meeting-Prep-and-Minutes.docx")
OUT_ART = "/opt/cursor/artifacts/Chanakya-Meeting-Prep-and-Minutes.docx"
CONSOLE = "https://strategic-advisor.vercel.app"
HEALTH = "https://webhook.lobstermoltys.com/health"


def build_doc() -> Document:
    doc = Document()
    for section in doc.sections:
        section.top_margin = Inches(0.85)
        section.bottom_margin = Inches(0.85)
        section.left_margin = Inches(1.0)
        section.right_margin = Inches(1.0)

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

    set_heading_font("Title", 22, "1A365D")
    set_heading_font("Heading 1", 15, "1A365D")
    set_heading_font("Heading 2", 12, "2C5282")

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

    doc.add_heading("Chanakya — Meeting Prep Reminders & Meeting Minutes", level=0)
    meta = doc.add_paragraph()
    meta.add_run("Last updated: ").bold = True
    meta.add_run("December 4, 2026 (America/New_York)\n")
    meta.add_run("Console: ").bold = True
    meta.add_run(f"{CONSOLE}\n")
    meta.add_run("Backend health: ").bold = True
    meta.add_run(HEALTH)

    doc.add_paragraph(
        "Two Chanakya meeting flows: (1) before the meeting — full prep reminder on email + WhatsApp; "
        "(2) after the meeting — Teams transcript → Claude minutes → email, with optional WhatsApp notice and Notion."
    )

    doc.add_heading("1. Meeting prep reminder (~15 minutes before)", level=1)
    doc.add_heading("What you get", level=2)
    doc.add_paragraph(
        "Automatic email and WhatsApp that start with a clear Reminder line, then always continue with prep — "
        "never a bare one-liner."
    )
    bullets(
        [
            "Reminder: <meeting> starts at <time> ET.",
            "When / Where",
            "Who (organizer + attendees)",
            "About (purpose)",
            "Prepare bullets",
            "Aware (context) + “Full detail emailed.”",
        ]
    )
    doc.add_paragraph(
        "Email includes the same Reminder headline plus the full structured brief and source calendar / related-email facts. "
        "No phone call for meeting prep."
    )

    doc.add_heading("How to turn it on", level=2)
    numbered(
        [
            "Open Lobster Console → Chanakya (Strategic Advisor / Daily Briefings).",
            "Leave “Send full prep reminder automatically 15 minutes before each meeting” checked.",
            "Set Calendar timezone (e.g. Eastern Standard Time).",
            "Confirm General → Contact Information has your email and WhatsApp.",
            "Confirm company Azure / Calendar credentials are saved (same as briefings).",
            "Save.",
        ]
    )

    doc.add_heading("On demand", level=2)
    bullets(
        [
            "Console: Send meeting prep now (next ~24 hours).",
            "WhatsApp: meeting prep or prep.",
        ]
    )

    doc.add_heading("What “good” looks like", level=2)
    table(
        ["Channel", "Expect"],
        [
            ["WhatsApp", "Reminder line + Who / About / Prepare"],
            ["Email", "Subject like Chanakya – Reminder: … starts at … with full HTML prep"],
        ],
    )
    note(
        "If you only see “Reminder: … starts at … ET.” with nothing under it, Render is likely on an old build. "
        "After deploy, /api/debug/version should mention meeting-reminder-full-prep (or newer)."
    )

    doc.add_heading("2. Meeting minutes (Teams transcript → Claude)", level=1)
    doc.add_heading("What you get", level=2)
    numbered(
        [
            "After an accepted calendar meeting ends, Chanakya finds it in the look-back window.",
            "Pulls the Teams transcript from Microsoft Graph — you do not dial in or join.",
            "Claude formats minutes: Purpose, Attendees, Items discussed, Action items.",
            "Emails the minutes to your Contact address.",
            "Optionally sends a short WhatsApp notice (full minutes stay in email).",
            "Optionally writes the same minutes into Notion.",
        ]
    )
    doc.add_paragraph("Cron checks about every 30 minutes.")

    doc.add_heading("Requirements", level=2)
    table(
        ["Requirement", "Why"],
        [
            ["Teams transcription enabled on the meeting", "Graph has no transcript without it"],
            ["Azure OnlineMeetingTranscript.Read.All + admin consent", "Lets Chanakya read transcripts"],
            ["Calendar / Teams Azure credentials in Console", "Same Graph app as briefings"],
            ["ANTHROPIC_API_KEY on Render", "Claude formats minutes via API"],
            ["Contact email configured", "Delivery target"],
        ],
    )

    doc.add_heading("How to turn it on", level=2)
    numbered(
        [
            "Console → Chanakya → Meeting minutes.",
            "Enable Process meeting minutes automatically (every 30 min).",
            "Prefer Only meetings I organized or accepted.",
            "Optionally enable Also send a short WhatsApp notice.",
            "Set Look back (hours) — default 4.",
            "Save.",
            "After a transcribed meeting ends, wait for the next cycle or click Process meeting minutes now.",
        ]
    )

    doc.add_heading("Optional Notion", level=2)
    numbered(
        [
            "Create an internal integration at https://www.notion.so/my-integrations.",
            "Share your Meeting Minutes page or database with that integration.",
            "In Console → Chanakya → Notion: enable Write minutes to Notion; paste token + parent page or database ID "
            "(or set NOTION_API_KEY on Render).",
            "Click Test Notion connection, then Save.",
        ]
    )
    note("Notion never joins the call; it only stores finished minutes.")

    doc.add_heading("3. Azure permissions checklist", level=1)
    bullets(
        [
            "Mail / Users / Calendar / Teams chat permissions already used for briefings.",
            "OnlineMeetingTranscript.Read.All for minutes.",
            "Related online-meeting read rights your tenant requires (ask IT for least privilege).",
            "Always Grant admin consent after adding permissions.",
        ]
    )

    doc.add_heading("4. Quick troubleshooting", level=1)
    table(
        ["Symptom", "Check"],
        [
            [
                "Bare Reminder one-liner only",
                "New backend deployed? Prep enabled? Calendar OK?",
            ],
            [
                "No prep at all",
                "Contact email/WhatsApp? Azure calendar UPN? Toggle not off?",
            ],
            [
                "No minutes",
                "Teams transcription on? OnlineMeetingTranscript.Read.All? Accepted filter? Look-back hours?",
            ],
            [
                "Notion empty",
                "Integration invited to page/DB? Token + parent ID? Test connection? Email may still work.",
            ],
        ],
    )

    doc.add_heading("5. Related docs", level=1)
    bullets(
        [
            "Lobster-Console-Agents-Cloud-Deployment-Guide.docx — full create & deploy guide",
            "SECURITY.md — Chanakya schedule and security notes",
            "Chanakya-Meeting-Prep-and-Minutes.md — markdown twin of this Word file",
        ]
    )
    return doc


def main():
    doc = build_doc()
    os.makedirs("/opt/cursor/artifacts", exist_ok=True)
    doc.save(OUT_REPO)
    doc.save(OUT_ART)
    print(OUT_REPO, os.path.getsize(OUT_REPO))
    print(OUT_ART, os.path.getsize(OUT_ART))


if __name__ == "__main__":
    main()
