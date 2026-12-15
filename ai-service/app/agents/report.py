"""Agent 6 · Report (FR-15): a one-to-three page PDF of an incident.

Produced on demand: the Node API sends the incident (as the incident page
shows it) plus its status history to POST /report/pdf, so the PDF always
shows the latest status. Built with fpdf2, which is pure Python (no DLLs).

The PDF's built-in fonts only cover Latin-1, so text is passed through
latin1() first: dashes and quotes become plain ones and any other character
becomes "?". Masked descriptions are already in English in this project.
"""
from datetime import datetime, timedelta, timezone

from fpdf import FPDF
from fpdf.enums import XPos, YPos

from app import config

GREEN = (46, 125, 50)  # the website's primary colour #2E7D32
GREY = (96, 96, 96)
TZ = timezone(timedelta(minutes=config.REPORT_UTC_OFFSET_MINUTES))

CATEGORY_LABELS = {
    "plastic_waste": "Plastic waste", "mixed_waste": "Mixed waste", "water_leak": "Water leak",
    "smoke": "Smoke", "sewage": "Sewage", "fallen_tree": "Fallen tree", "uncertain": "Uncertain",
}
STATUS_LABELS = {
    "submitted": "Submitted", "verified": "Verified", "assigned": "Assigned", "in_progress": "In progress",
    "resolved": "Resolved", "rejected": "Rejected", "duplicate": "Duplicate",
}
FACTOR_LABELS = {
    "issueSeverity": "Issue severity", "sensitiveLocation": "Sensitive location",
    "affectedArea": "Affected area", "recurrence": "Recurrence (30 days)",
}
SENSITIVE_LABELS = {"school": "School", "hospital": "Hospital", "water_body": "Water body", "residential": "Homes"}

_REPLACEMENTS = {"–": "-", "—": "-", "‘": "'", "’": "'", "“": '"',
                 "”": '"', "•": "-", "…": "...", "→": "->", " ": " "}


# ---------- Pure helpers (unit-tested) ----------
def latin1(value) -> str:
    text = "" if value is None else str(value)
    for k, v in _REPLACEMENTS.items():
        text = text.replace(k, v)
    return text.encode("latin-1", errors="replace").decode("latin-1")


def fmt_time(iso: str | None) -> str:
    if not iso:
        return "-"
    try:
        dt = datetime.fromisoformat(str(iso).replace("Z", "+00:00")).astimezone(TZ)
    except ValueError:
        return latin1(iso)
    return f"{dt.day} {dt:%b %Y, %H:%M} {config.REPORT_TZ_LABEL}"


def short_id(incident_id) -> str:
    return str(incident_id)[-6:].upper()


def category_text(incident: dict) -> str:
    ai = incident.get("ai") or {}
    if ai.get("status") != "done":
        return "AI analysis pending"
    text = CATEGORY_LABELS.get(ai.get("category"), ai.get("category") or "-")
    if ai.get("confidence") is not None:
        text += f" (confidence {ai['confidence']:.2f})"
    if ai.get("needsReview"):
        text += " - needs review"
    return text


# The AI analysis row is called "Duplicate check", not "Duplicate": "Duplicate" is
# also one of the 7 statuses (Summary and Status history), and a bold "Duplicate"
# label read as if the report's status were Duplicate (M5 check 3/4 finding).
DUPLICATE_LABEL = "Duplicate check"


def duplicate_text(incident: dict) -> str:
    """Agent 3's verdict in words, matching the incident page."""
    dup = (incident.get("ai") or {}).get("duplicate") or {}
    reason = dup.get("reason")
    if not dup.get("isDuplicate"):
        return f"Not a duplicate - {reason}" if reason else "Not a duplicate - no similar report nearby"
    text = "Likely duplicate"
    if dup.get("matchId"):
        text += f" of report #{short_id(dup['matchId'])}"
    if dup.get("distanceM") is not None:
        text += f" ({round(dup['distanceM'])} m away)"
    if reason:
        text += f". {reason}"
    if incident.get("status") == "duplicate":
        text += ". Confirmed by a reviewer"
    return text


# ---------- PDF ----------
class IncidentPDF(FPDF):
    def footer(self):
        self.set_y(-12)
        self.set_font("Helvetica", "", 8)
        self.set_text_color(*GREY)
        self.cell(0, 5, f"EcoResolve AI - generated {fmt_time(datetime.now(timezone.utc).isoformat())}"
                        f" - page {self.page_no()}/{{nb}}", align="C")

    def heading(self, text: str):
        self.ln(3)
        self.set_font("Helvetica", "B", 12)
        self.set_text_color(*GREEN)
        self.cell(0, 7, latin1(text), new_x=XPos.LMARGIN, new_y=YPos.NEXT)
        self.set_text_color(0, 0, 0)

    def row(self, label: str, value):
        self.set_font("Helvetica", "B", 9.5)
        self.cell(45, 5.5, latin1(label))
        self.set_font("Helvetica", "", 9.5)
        self.multi_cell(0, 5.5, latin1(value), new_x=XPos.LMARGIN, new_y=YPos.NEXT)

    def link_row(self, label: str, text: str, url: str):
        """A label + a clickable link (opens the map app from the PDF)."""
        self.set_font("Helvetica", "B", 9.5)
        self.cell(45, 5.5, latin1(label))
        self.set_font("Helvetica", "U", 9.5)
        self.set_text_color(21, 101, 192)
        self.cell(0, 5.5, latin1(text), link=url, new_x=XPos.LMARGIN, new_y=YPos.NEXT)
        self.set_text_color(0, 0, 0)

    def subheading(self, text: str, source_ref: str | None = None):
        """A bold line such as "Precautions", with its source reference beside it."""
        self.set_font("Helvetica", "B", 9.5)
        self.cell(self.get_string_width(latin1(text)) + 2, 6, latin1(text))
        if source_ref:
            self.set_font("Helvetica", "", 8.5)
            self.set_text_color(*GREY)
            self.cell(0, 6, latin1(f"(Source {source_ref})"))
            self.set_text_color(0, 0, 0)
        self.ln(6)

    def para(self, text: str, size: float = 9.5):
        self.set_font("Helvetica", "", size)
        self.multi_cell(0, 5, latin1(text), new_x=XPos.LMARGIN, new_y=YPos.NEXT)

    def items(self, values: list[str], numbered: bool = False):
        self.set_font("Helvetica", "", 9.5)
        for i, v in enumerate(values, 1):
            mark = f"{i}." if numbered else "-"
            self.cell(6, 5, mark)
            self.multi_cell(0, 5, latin1(v), new_x=XPos.LMARGIN, new_y=YPos.NEXT)


def _photo(pdf: IncidentPDF, url: str | None):
    """Embed the photo; a PDF without it is better than no PDF."""
    if not url:
        return
    try:
        from app.agents.vision import fetch_image  # resizes Cloudinary photos to 640 px

        image = fetch_image(url)
        width = 90
        height = width * image.height / image.width
        if height > 75:
            width, height = width * 75 / height, 75
        if pdf.get_y() + height > pdf.h - 20:
            pdf.add_page()
        # Re-encode as an 800 px JPEG: a raw image would make the PDF megabytes big
        import io

        image.thumbnail((800, 800))
        jpeg = io.BytesIO()
        image.save(jpeg, format="JPEG", quality=80)
        pdf.image(jpeg, x=pdf.l_margin, w=width, h=height)
        pdf.ln(2)
    except Exception as err:  # noqa: BLE001 (any download or image error)
        pdf.set_text_color(*GREY)
        pdf.para(f"(Photo could not be included: {str(err).splitlines()[0]})", 8.5)
        pdf.set_text_color(0, 0, 0)


def maps_url(lat: float, lng: float) -> str:
    return f"https://www.google.com/maps/search/?api=1&query={lat:.6f},{lng:.6f}"


def location_text(incident: dict) -> str | None:
    """The pin as a place name (Issue 4); the coordinates only when no name is known."""
    place = (incident.get("place") or {}).get("name")
    if place:
        return place
    coords = (incident.get("location") or {}).get("coordinates") or []
    return f"{coords[1]:.5f}, {coords[0]:.5f}" if len(coords) == 2 else None


def source_refs(sources: list[dict]) -> list[tuple[str, dict]]:
    """[("[1]", source), ...]: numbered so each part of the recommendation can cite one."""
    usable = [s for s in sources or [] if s.get("title") or s.get("url")]
    return [(f"[{i}]", s) for i, s in enumerate(usable, 1)]


def _recommendation(pdf: "IncidentPDF", rec: dict):
    """FR-14 in the PDF: department, precautions and action steps, each with its source."""
    pdf.heading("Recommended action")
    if not rec.get("department"):
        pdf.para("No recommendation is available yet. It appears once the AI analysis has run.")
        return
    refs = source_refs(rec.get("sources"))
    ref = ", ".join(r for r, _ in refs) or None
    if rec.get("retrievedForPdf"):
        pdf.set_text_color(*GREY)
        pdf.para("Note: the AI analysis has not completed for this report, so this recommendation was "
                 "retrieved from the knowledge base when the PDF was generated, using the report's "
                 f"category ({CATEGORY_LABELS.get(rec.get('basedOnCategory'), rec.get('basedOnCategory') or '-')}) "
                 "and description. A reviewer should confirm it.", 8.5)
        pdf.set_text_color(0, 0, 0)
    pdf.subheading("Responsible department", ref)
    pdf.para(rec["department"])
    if rec.get("precautions"):
        pdf.subheading("Precautions", ref)
        pdf.items(rec["precautions"])
    if rec.get("actionSteps"):
        pdf.subheading("Action steps", ref)
        pdf.items(rec["actionSteps"], numbered=True)
    if refs:
        pdf.subheading("Sources")
        pdf.set_font("Helvetica", "", 8.5)
        for r, s in refs:
            pdf.cell(8, 5, r)
            title = latin1(s.get("title") or s.get("url"))
            if s.get("url"):
                pdf.multi_cell(0, 5, f"{title} - {latin1(s['url'])}", link=s["url"],
                               new_x=XPos.LMARGIN, new_y=YPos.NEXT)
            else:
                pdf.multi_cell(0, 5, title, new_x=XPos.LMARGIN, new_y=YPos.NEXT)
    if rec.get("entryTitle") or rec.get("entryKey"):
        pdf.set_text_color(*GREY)
        pdf.para(f"Knowledge-base entry: {rec.get('entryTitle') or rec.get('entryKey')}", 8)
        pdf.set_text_color(0, 0, 0)


def build_pdf(incident: dict, status_history: list[dict], include_photo: bool = True) -> bytes:
    ai = incident.get("ai") or {}
    pdf = IncidentPDF(format="A4")
    pdf.set_auto_page_break(auto=True, margin=16)
    pdf.set_title(f"Incident {short_id(incident.get('_id'))}")
    pdf.set_author("EcoResolve AI")
    pdf.add_page()

    # Title band
    pdf.set_fill_color(*GREEN)
    pdf.set_text_color(255, 255, 255)
    pdf.set_font("Helvetica", "B", 16)
    pdf.cell(0, 12, latin1(f"  EcoResolve AI - Incident #{short_id(incident.get('_id'))}"),
             fill=True, new_x=XPos.LMARGIN, new_y=YPos.NEXT)
    pdf.set_text_color(0, 0, 0)
    pdf.set_fill_color(236, 243, 236)  # tables: light green headings, not the title's green
    pdf.set_draw_color(200, 200, 200)
    pdf.ln(3)

    # Summary
    prio = ai.get("priority") or {}
    coords = (incident.get("location") or {}).get("coordinates") or []
    pdf.heading("Summary")
    pdf.row("Status", STATUS_LABELS.get(incident.get("status"), incident.get("status") or "-"))
    pdf.row("Priority", f"{prio['band']} - {prio['score']:.2f}" if prio.get("band") else "Not yet scored")
    pdf.row("AI category", category_text(incident))
    if incident.get("reviewerCategory"):
        pdf.row("Reviewer category", CATEGORY_LABELS.get(incident["reviewerCategory"], incident["reviewerCategory"]))
    if incident.get("assignedDepartment"):
        pdf.row("Assigned to", incident["assignedDepartment"])
    pdf.row("Reported", fmt_time(incident.get("createdAt")))
    reporter = incident.get("reporterId")
    if isinstance(reporter, dict) and reporter.get("name"):  # only sent for reviewers (NFR-04)
        pdf.row("Reported by", f"{reporter['name']} ({reporter.get('email', '')})")
    if location_text(incident):
        pdf.row("Location", location_text(incident))
    if len(coords) == 2:
        pdf.link_row("Map", f"Open in Google Maps ({coords[1]:.5f}, {coords[0]:.5f})",
                     maps_url(coords[1], coords[0]))
    if incident.get("address"):
        pdf.row("Landmark", incident["address"])
    near = [SENSITIVE_LABELS.get(s, s) for s in incident.get("sensitiveLocations") or []]
    pdf.row("Near", ", ".join(near) or "None ticked")
    pdf.row("Affected area", (incident.get("affectedArea") or "-").capitalize())

    pdf.heading("Photo and description")
    if include_photo:
        _photo(pdf, (incident.get("image") or {}).get("url"))
    pdf.para(f'"{incident.get("description", "")}"')

    # AI analysis
    pdf.heading("AI analysis")
    if ai.get("status") == "failed":
        pdf.para("The AI analysis could not run for this report. A reviewer can re-run it from the "
                 "review page; the report itself is saved.")
    elif ai.get("status") != "done":
        pdf.para("The AI analysis has not finished for this incident yet.")
    else:
        pdf.row(DUPLICATE_LABEL, duplicate_text(incident))
        if prio.get("factors"):
            pdf.ln(1)
            pdf.set_font("Helvetica", "", 9)
            with pdf.table(col_widths=(60, 30, 30, 30), text_align=("LEFT", "RIGHT", "RIGHT", "RIGHT"),
                           line_height=5.5) as table:
                head = table.row()
                for h in ("Priority factor", "Value", "Weight", "Contribution"):
                    head.cell(h)
                for f in prio["factors"]:
                    r = table.row()
                    r.cell(latin1(FACTOR_LABELS.get(f["name"], f["name"])))
                    r.cell(f"{f['value']:.2f}")
                    r.cell(f"{f['weight']:.2f}")
                    r.cell(f"{f['contribution']:.3f}")
                total = table.row()
                total.cell("Score")
                total.cell("")
                total.cell("")
                total.cell(f"{prio['score']:.3f}")

    # Recommendation (FR-14): always a section, each part citing its source
    _recommendation(pdf, ai.get("recommendation") or {})

    # Status history
    pdf.heading("Status history")
    pdf.set_font("Helvetica", "", 9)
    with pdf.table(col_widths=(40, 45, 35, 60), line_height=5.5) as table:
        head = table.row()
        for h in ("When", "Change", "By", "Note"):
            head.cell(h)
        for h in status_history:
            r = table.row()
            r.cell(fmt_time(h.get("createdAt")))
            frm = STATUS_LABELS.get(h.get("from"), "New") if h.get("from") else "New"
            r.cell(latin1(f"{frm} -> {STATUS_LABELS.get(h.get('to'), h.get('to'))}"))
            by = h.get("changedBy") or {}
            r.cell(latin1(by.get("name") or by.get("role") or "-"))
            r.cell(latin1(h.get("note") or ""))

    return bytes(pdf.output())
