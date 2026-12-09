from fastapi.testclient import TestClient

from app.main import app

# Not used as a context manager, so the startup hook (CLIP loading) does not run
client = TestClient(app)

VALID_REQUEST = {
    "incidentId": "6741f0c2a1b2c3d4e5f60718",
    "description": "Plastic dumped near the school gate, call 9876543210",
    "imageUrl": "https://placehold.co/640x400",
    "location": {"lat": 13.0827, "lng": 80.2707},
    "sensitiveLocations": ["school"],
    "affectedArea": "medium",
    "reportedAt": "2026-11-23T10:15:00Z",
    "nearby": [],
    "reportsNearbyLast30d": 3,
}


def test_health_is_ok():
    res = client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["ok"] is True
    assert body["agents"]["intake"] == "live"


def test_analyze_returns_the_contract_shape():
    res = client.post("/analyze", json=VALID_REQUEST)
    assert res.status_code == 200
    assert set(res.json()) == {
        "intake", "vision", "duplicate", "priority",
        "recommendation", "embeddings", "runLog", "totalMs",
    }


def test_analyze_uses_the_real_intake_agent():
    body = client.post("/analyze", json=VALID_REQUEST).json()
    assert body["intake"]["maskedDescription"] == "Plastic dumped near the school gate, call [PHONE]"
    assert body["intake"]["maskedCount"] == 1


def test_vision_failure_never_fails_the_request():
    # No model is loaded in tests, so vision falls back to Needs review (FR-19)
    body = client.post("/analyze", json=VALID_REQUEST).json()
    assert body["vision"]["needsReview"] is True
    assert body["vision"]["category"] == "uncertain"
    vision_step = next(s for s in body["runLog"] if s["agent"] == "vision")
    assert vision_step["ok"] is False and vision_step["error"]


def test_run_log_has_one_entry_per_agent_with_timings():
    body = client.post("/analyze", json=VALID_REQUEST).json()
    assert [s["agent"] for s in body["runLog"]] == [
        "intake", "vision", "duplicate", "priority", "recommendation",
    ]
    assert all(isinstance(s["ms"], int) for s in body["runLog"])


def test_analyze_rejects_a_short_description():
    bad = {**VALID_REQUEST, "description": "too short"}
    assert client.post("/analyze", json=bad).status_code == 422


def test_analyze_rejects_an_unknown_affected_area():
    bad = {**VALID_REQUEST, "affectedArea": "huge"}
    assert client.post("/analyze", json=bad).status_code == 422


def test_analyze_runs_the_live_priority_and_recommendation_agents():
    body = client.post("/analyze", json=VALID_REQUEST).json()
    assert body["priority"]["band"] in {"High", "Medium", "Low"}
    assert body["recommendation"]["sources"]
    assert isinstance(body["totalMs"], int)


def test_analyze_accepts_a_reviewer_category():
    body = client.post("/analyze", json={**VALID_REQUEST, "reviewerCategory": "sewage"}).json()
    assert body["priority"]["basedOnCategory"] == "sewage"


def test_health_lists_every_agent():
    agents = client.get("/health").json()["agents"]
    assert set(agents) == {"intake", "vision", "duplicate", "priority", "recommendation", "report"}


def test_report_pdf_returns_a_pdf():
    incident = {"_id": "6741f0c2a1b2c3d4e5f60718", "description": "Plastic near the gate",
                "status": "submitted", "ai": {"status": "pending"}, "createdAt": "2026-12-03T04:45:00Z"}
    res = client.post("/report/pdf", json={"incident": incident, "statusHistory": []})
    assert res.status_code == 200
    assert res.headers["content-type"] == "application/pdf"
    assert res.content.startswith(b"%PDF")
    assert "incident-F60718.pdf" in res.headers["content-disposition"]


def test_report_pdf_needs_an_incident_id():
    assert client.post("/report/pdf", json={"incident": {}}).status_code == 422


def test_pdf_recommendation_is_retrieved_when_the_analysis_has_none():
    from app import main
    from app.agents import recommend

    recommend.load()  # keyword mode: no models in tests
    incident = {"_id": "6741f0c2a1b2c3d4e5f60718", "description": "Plastic bottles dumped by the roadside",
                "ai": {"status": "failed"}, "reviewerCategory": None}
    rec = main.recommendation_for_pdf(incident)
    assert rec["retrievedForPdf"] is True
    assert rec["department"] and rec["precautions"] and rec["actionSteps"] and rec["sources"]
    res = client.post("/report/pdf", json={"incident": {**incident, "status": "submitted",
                                                        "location": {"coordinates": [77.1, 11.0]}},
                                           "statusHistory": []})
    assert res.status_code == 200 and res.content.startswith(b"%PDF")
