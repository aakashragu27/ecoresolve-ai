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


def test_duplicate_row_is_labelled_so_it_cannot_be_read_as_the_status():
    assert report.DUPLICATE_LABEL == "Duplicate check"
    assert report.DUPLICATE_LABEL not in report.STATUS_LABELS.values()


def test_duplicate_text_for_an_original_report():
    original = {"ai": {"duplicate": {"isDuplicate": False, "matchId": None, "distanceM": None,
                                     "reason": "No earlier report within 100 m and 72 h"}}}
    assert report.duplicate_text(original) == "Not a duplicate - No earlier report within 100 m and 72 h"
    assert report.duplicate_text({"ai": {}}) == "Not a duplicate - no similar report nearby"


def test_duplicate_text_for_a_likely_duplicate():
    # The live M5 pair: #C71C0E is the same photo as #C71C0B
    dup = {"status": "submitted", "ai": {"duplicate": {
        "isDuplicate": True, "matchId": "6b201762e1090230a8c71c0b", "distanceM": 0,
        "reason": "Same photo as a report 0 m away, 0 h earlier"}}}
    assert report.duplicate_text(dup) == ("Likely duplicate of report #C71C0B (0 m away). "
                                          "Same photo as a report 0 m away, 0 h earlier")
    assert report.duplicate_text({**dup, "status": "duplicate"}).endswith(". Confirmed by a reviewer")


def test_duplicate_text_without_match_id_or_distance_never_prints_none():
    text = report.duplicate_text({"ai": {"duplicate": {"isDuplicate": True}}})
    assert text == "Likely duplicate" and "None" not in text


def test_latin1_replaces_dashes_quotes_and_unknown_characters():
    assert report.latin1("a – b “c” • d") == 'a - b "c" - d'
    assert report.latin1("₹50 தமிழ்") .startswith("?50")
    assert report.latin1(None) == ""


def test_times_are_shown_in_ist():
    assert report.fmt_time("2026-12-03T04:45:00.000Z") == "3 Dec 2026, 10:15 IST"
    assert report.fmt_time(None) == "-"


def test_short_id_is_the_last_six_characters():
    assert report.short_id("6741f0c2a1b2c3d4e5f60718") == "F60718"


# ---------- A7 fixes: place names (Issue 4) and sourced recommendation (Issue 5) ----------
def test_location_is_the_place_name_when_known():
    named = {**INCIDENT, "place": {"name": "Nethaji Nagar, Rathinapuri, Coimbatore"}}
    assert report.location_text(named) == "Nethaji Nagar, Rathinapuri, Coimbatore"
    assert report.location_text(INCIDENT) == "13.08270, 80.27070"
    assert report.location_text({}) is None


def test_maps_url_points_at_the_pin():
    assert report.maps_url(11.00416, 77.10859) == \
        "https://www.google.com/maps/search/?api=1&query=11.004160,77.108590"


def test_source_refs_are_numbered_and_skip_empty_sources():
    refs = report.source_refs([{"title": "MoEFCC", "url": "https://moef.gov.in/"}, {}, {"url": "https://x"}])
    assert [r for r, _ in refs] == ["[1]", "[2]"]
    assert report.source_refs(None) == []


def test_pdf_builds_for_a_failed_analysis_with_a_retrieved_recommendation():
    rec = {**INCIDENT["ai"]["recommendation"], "retrievedForPdf": True, "basedOnCategory": "mixed_waste"}
    failed = {**INCIDENT, "place": {"name": "Rathinapuri, Coimbatore"}, "ai": {"status": "failed", "recommendation": rec}}
    assert report.build_pdf(failed, HISTORY[:1], include_photo=False).startswith(b"%PDF")


def test_pdf_builds_without_any_recommendation():
    bare = {**INCIDENT, "ai": {"status": "failed"}}
    assert report.build_pdf(bare, HISTORY[:1], include_photo=False).startswith(b"%PDF")
