from app.agents import report

INCIDENT = {
    "_id": "6741f0c2a1b2c3d4e5f60718",
    "description": "Plastic dumped near the school gate, call [PHONE]",
    "image": {"url": "https://res.cloudinary.com/demo/image/upload/sample.jpg"},
    "location": {"type": "Point", "coordinates": [80.2707, 13.0827]},
    "address": "Near Anna Nagar bus stop",
    "sensitiveLocations": ["school"],
    "affectedArea": "medium",
    "status": "assigned",
    "assignedDepartment": "Solid Waste Management",
    "createdAt": "2026-12-03T04:45:00.000Z",
    "reviewerCategory": "mixed_waste",
    "ai": {
        "status": "done", "category": "plastic_waste", "confidence": 0.71, "needsReview": False,
        "duplicate": {"isDuplicate": False, "distanceM": 42},
        "priority": {"score": 0.74, "band": "High", "factors": [
            {"name": "issueSeverity", "value": 0.5, "weight": 0.3, "contribution": 0.15}]},
        "recommendation": {"department": "Solid Waste Management", "precautions": ["Wear gloves – always"],
                           "actionSteps": ["Collect", "Segregate", "Re-check"],
                           "sources": [{"title": "MoEFCC", "url": "https://moef.gov.in/"}]},
    },
}
HISTORY = [
    {"from": None, "to": "submitted", "createdAt": "2026-12-03T04:45:00Z", "changedBy": {"role": "citizen"}},
    {"from": "submitted", "to": "verified", "createdAt": "2026-12-03T06:00:00Z", "changedBy": {"name": "Priya"}},
    {"from": "verified", "to": "assigned", "createdAt": "2026-12-03T07:00:00Z",
     "changedBy": {"name": "Priya"}, "note": "Sent to ward 8 – urgent"},
]


def test_build_pdf_returns_a_pdf():
    pdf = report.build_pdf(INCIDENT, HISTORY, include_photo=False)
    assert pdf.startswith(b"%PDF")
    assert len(pdf) > 1500


def test_pdf_builds_for_an_incident_still_pending():
    pending = {**INCIDENT, "ai": {"status": "pending"}, "reviewerCategory": None}
    assert report.build_pdf(pending, HISTORY[:1], include_photo=False).startswith(b"%PDF")


def test_pdf_survives_a_photo_that_cannot_be_downloaded():
    broken = {**INCIDENT, "image": {"url": "http://127.0.0.1:9/nothing.jpg"}}
    assert report.build_pdf(broken, HISTORY).startswith(b"%PDF")


def test_latin1_replaces_dashes_quotes_and_unknown_characters():
    assert report.latin1("a – b “c” • d") == 'a - b "c" - d'
    assert report.latin1("₹50 தமிழ்") .startswith("?50")
    assert report.latin1(None) == ""


def test_times_are_shown_in_ist():
    assert report.fmt_time("2026-12-03T04:45:00.000Z") == "3 Dec 2026, 10:15 IST"
    assert report.fmt_time(None) == "-"


def test_short_id_is_the_last_six_characters():
    assert report.short_id("6741f0c2a1b2c3d4e5f60718") == "F60718"
