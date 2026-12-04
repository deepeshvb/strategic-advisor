#!/usr/bin/env python3
"""Generate sample WhatsApp / email message mockup PNGs for the visual docs."""
from __future__ import annotations

import os
from PIL import Image, ImageDraw, ImageFont

OUT = "/opt/cursor/artifacts/docs-screenshots"
REPO_OUT = os.path.join(os.path.dirname(__file__), "images", "samples")
os.makedirs(OUT, exist_ok=True)
os.makedirs(REPO_OUT, exist_ok=True)

W = 920


def font(size: int, bold: bool = False):
    candidates = [
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf" if bold else "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf" if bold else "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
    ]
    for path in candidates:
        if os.path.exists(path):
            return ImageFont.truetype(path, size)
    return ImageFont.load_default()


def wrap(draw, text, fnt, max_w):
    lines = []
    for paragraph in text.split("\n"):
        if not paragraph:
            lines.append("")
            continue
        words = paragraph.split(" ")
        cur = ""
        for w in words:
            trial = (cur + " " + w).strip()
            if draw.textlength(trial, font=fnt) <= max_w:
                cur = trial
            else:
                if cur:
                    lines.append(cur)
                cur = w
        lines.append(cur)
    return lines


def save(img: Image.Image, name: str):
    p1 = os.path.join(OUT, name)
    p2 = os.path.join(REPO_OUT, name)
    img.save(p1, "PNG")
    img.save(p2, "PNG")
    print("saved", p1)


def whatsapp_card(title: str, body: str, channel_note: str, filename: str, accent=(37, 211, 102)):
    pad = 28
    f_title = font(22, True)
    f_body = font(16)
    f_meta = font(13)
    # measure
    tmp = Image.new("RGB", (W, 200), "white")
    d = ImageDraw.Draw(tmp)
    body_lines = wrap(d, body, f_body, W - pad * 2 - 40)
    line_h = 24
    h = pad + 56 + 18 + len(body_lines) * line_h + 70
    img = Image.new("RGB", (W, h), (236, 229, 221))  # WA chat bg-ish
    draw = ImageDraw.Draw(img)
    # bubble
    bubble = [20, 20, W - 20, h - 50]
    draw.rounded_rectangle(bubble, radius=18, fill=(255, 255, 255))
    # accent bar
    draw.rounded_rectangle([20, 20, 28, h - 50], radius=4, fill=accent)
    draw.text((44, 32), title, font=f_title, fill=(17, 27, 33))
    y = 68
    for line in body_lines:
        draw.text((44, y), line, font=f_body, fill=(33, 33, 33))
        y += line_h
    draw.text((44, h - 38), channel_note, font=f_meta, fill=(80, 80, 80))
    save(img, filename)


def email_card(subject: str, body: str, filename: str):
    pad = 28
    f_subj = font(20, True)
    f_meta = font(13)
    f_body = font(15)
    tmp = Image.new("RGB", (W, 200), "white")
    d = ImageDraw.Draw(tmp)
    body_lines = wrap(d, body, f_body, W - pad * 2 - 36)
    line_h = 22
    h = 120 + len(body_lines) * line_h + 40
    img = Image.new("RGB", (W, h), (245, 247, 250))
    draw = ImageDraw.Draw(img)
    draw.rounded_rectangle([16, 16, W - 16, h - 16], radius=12, fill=(255, 255, 255), outline=(220, 224, 230))
    draw.text((36, 28), "✉ Email", font=f_meta, fill=(100, 116, 139))
    draw.text((36, 52), subject, font=f_subj, fill=(15, 23, 42))
    draw.line([(36, 88), (W - 36, 88)], fill=(226, 232, 240), width=1)
    y = 104
    for line in body_lines:
        draw.text((36, y), line, font=f_body, fill=(30, 41, 59))
        y += line_h
    save(img, filename)


def channel_map_diagram(filename: str):
    """Simple graphic: agents → channels."""
    rows = [
        ("Chanakya", "Morning/evening brief · Meeting prep Reminder · Meeting minutes · Urgent", "WhatsApp + Email"),
        ("Chief of Staff", "Health / WARN / OK reports · Remediations", "WhatsApp (+ console)"),
        ("Henry", "Trip plans · Reservation window alerts · Price alerts · Voice reminders", "WhatsApp + Email + Phone"),
        ("StarkNavigator", "Morning digest · Hot buy alerts", "WhatsApp + Email"),
        ("Beer Mule", "Hunt spotted alerts", "WhatsApp"),
        ("Kandidly", "Screening summary · Full report", "WhatsApp + Email"),
    ]
    f_h = font(20, True)
    f = font(14)
    f_b = font(14, True)
    row_h = 78
    h = 70 + len(rows) * row_h + 30
    img = Image.new("RGB", (W, h), (15, 23, 42))
    draw = ImageDraw.Draw(img)
    draw.text((28, 24), "Where each agent sends messages", font=f_h, fill=(248, 250, 252))
    y = 64
    for name, what, where in rows:
        draw.rounded_rectangle([20, y, W - 20, y + row_h - 10], radius=12, fill=(30, 41, 59))
        draw.text((36, y + 12), name, font=f_b, fill=(125, 211, 252))
        draw.text((36, y + 36), what, font=f, fill=(226, 232, 240))
        # channel pill
        tw = draw.textlength(where, font=f_b) + 24
        draw.rounded_rectangle([W - 40 - tw, y + 22, W - 36, y + 50], radius=14, fill=(16, 185, 129))
        draw.text((W - 28 - tw, y + 28), where, font=f_b, fill=(15, 23, 42))
        y += row_h
    save(img, filename)


def main():
    channel_map_diagram("00-agent-channel-map.png")

    whatsapp_card(
        "👔 Chief of Staff — ✅ OK",
        "✅ Platform: Core services healthy\n"
        "✅ Chanakya: Briefings + meeting prep healthy\n"
        "✅ Henry: Travel agent enabled\n"
        "✅ StarkNavigator: Enabled; morning digest configured\n"
        "💤 Beer Mule: No enabled hunts\n"
        "✅ Kandidly: Hiring screener enabled\n\n"
        "Reply \"cos\" for health · \"cos improve\" / \"cos invent\" for upgrades & new agents.",
        "Delivered to: WhatsApp (CEO contact)",
        "sample-cos-whatsapp.png",
        accent=(59, 130, 246),
    )

    whatsapp_card(
        "☀️ Morning briefing",
        "Start-of-Day Briefing — sentiment pulse + what to take care of today.\n\n"
        "1. Urgent / Needs Attention …\n"
        "2. Not-copied items across mailboxes …\n"
        "3. Calendar highlights …\n\n"
        "📧 Also emailed to demo@example.com",
        "Delivered to: WhatsApp + Email · ~8:00 AM ET",
        "sample-chanakya-brief-whatsapp.png",
    )

    whatsapp_card(
        "Reminder: OM Team Huddle starts at 11:30 AM ET.",
        "When: 11:30 AM ET – 12:00 PM ET\n"
        "Where: Online / Teams\n"
        "Who: Org: Deepesh · Alice, Bob, Priya\n"
        "About: Daily ops sync — open tickets, blockers, handoffs.\n"
        "Prepare:\n"
        "• Skim invite agenda; decide desired outcome\n"
        "• Note what you need from Alice, Bob\n"
        "• Be ready on recent thread: “Q3 collections”\n"
        "Aware: No prior email context found — ask clarifying questions.\n"
        "Full detail emailed.",
        "Delivered to: WhatsApp + Email · ~15 min before meeting · no phone call",
        "sample-chanakya-meeting-prep-whatsapp.png",
    )

    email_card(
        "Chanakya – Reminder: OM Team Huddle starts at 11:30 AM ET",
        "Structured prep from calendar invite, attendees, and related email.\n\n"
        "What this is about — Daily ops huddle for open issues…\n"
        "Participants — Organizer + required attendees…\n"
        "Prepare / bring — concrete bullets…\n"
        "Be aware of — related threads…\n"
        "Suggested talking points — …\n\n"
        "+ Source details (calendar + related email) attached below in the HTML email.",
        "sample-chanakya-meeting-prep-email.png",
    )

    email_card(
        "Chanakya – Meeting minutes: OM Team Huddle",
        "Purpose — Align on ops blockers and owners.\n"
        "Attendees — Deepesh, Alice, Bob (accepted)…\n"
        "Items discussed — …\n"
        "Action items — Alice: send revised forecast by Fri; Bob: close ticket #4421.\n\n"
        "Source: Teams transcript via Microsoft Graph (no dial-in).\n"
        "Optional: same minutes written to Notion.",
        "sample-chanakya-meeting-minutes-email.png",
    )

    whatsapp_card(
        "🍽 Henry – Reservation window open NOW",
        "Una Pizza Napoletana, NYC\n"
        "Party size: 2. Reservations for 2 weeks ahead just opened at 9:00 AM ET.\n"
        "Book immediately — slots fill in seconds.\n"
        "Book: https://…",
        "Delivered to: WhatsApp + Email (immediate). Voice reminder calls optional for saved appointments.",
        "sample-henry-whatsapp.png",
        accent=(249, 115, 22),
    )

    whatsapp_card(
        "StarkNavigator – Hot buy alert",
        "Symbol XYZ looks attractive vs your written criteria.\n"
        "Thesis: …\n"
        "Risk notes: …\n\n"
        "Full daily digest is emailed at the scheduled morning time.",
        "Delivered to: WhatsApp + Email",
        "sample-stark-whatsapp.png",
        accent=(168, 85, 247),
    )

    whatsapp_card(
        "🍺 Beer Hunt: spotted",
        "Now tracking “Pliny the Elder” — a matching Untappd sighting was found in your hunt area.\n"
        "Check Lobster Console → Beer Mule for details.",
        "Delivered to: WhatsApp",
        "sample-beer-mule-whatsapp.png",
        accent=(234, 179, 8),
    )

    whatsapp_card(
        "Kandidly – Backend Engineer",
        "1. Ada Lovelace — 8/10 Strong fit\n"
        "2. Alan Turing — 7/10 Possible fit\n\n"
        "Full report sent to your email.",
        "Delivered to: WhatsApp summary + Email full report",
        "sample-kandidly-whatsapp.png",
        accent=(14, 165, 233),
    )

    print("sample graphics ready")


if __name__ == "__main__":
    main()
