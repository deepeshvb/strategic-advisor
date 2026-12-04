#!/usr/bin/env python3
"""Deprecated: visuals are built into the main deployment guide.

Run: python3 docs/_build_agents_cloud_guide.py
"""
from __future__ import annotations

import os
from docx import Document

HERE = os.path.dirname(__file__)
OUT_REPO = os.path.join(HERE, "Lobster-Console-Visual-Operators-Guide.docx")
OUT_ART = "/opt/cursor/artifacts/Lobster-Console-Visual-Operators-Guide.docx"
OUT_MD = os.path.join(HERE, "Lobster-Console-Visual-Operators-Guide.md")


def main():
    doc = Document()
    doc.add_heading("Visual Operators Guide — merged into deployment guide", level=0)
    doc.add_paragraph(
        "Screenshots and sample WhatsApp/email messages are included in "
        "Lobster-Console-Agents-Cloud-Deployment-Guide.docx (Parts A, D, and E)."
    )
    for line in [
        "Part A — Agent → channel map",
        "Part D — Console UI screenshots",
        "Part E — Sample messages and delivery channels",
    ]:
        doc.add_paragraph(line, style="List Bullet")
    os.makedirs("/opt/cursor/artifacts", exist_ok=True)
    doc.save(OUT_REPO)
    doc.save(OUT_ART)
    with open(OUT_MD, "w", encoding="utf-8") as f:
        f.write(
            "# Lobster Console — Visual Operators Guide (merged)\n\n"
            "See [Lobster-Console-Agents-Cloud-Deployment-Guide.docx]"
            "(./Lobster-Console-Agents-Cloud-Deployment-Guide.docx).\n"
        )
    print(OUT_REPO, os.path.getsize(OUT_REPO))


if __name__ == "__main__":
    main()
