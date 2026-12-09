from app import pipeline
from app.agents import text_embedder, vision

REQUEST = {
    "incidentId": "6741f0c2a1b2c3d4e5f60718",
    "description": "Garbage being burned near the school gate, call 9876543210",
    "imageUrl": "https://placehold.co/640x400",
    "location": {"lat": 13.0827, "lng": 80.2707},
    "sensitiveLocations": ["school"],
    "affectedArea": "medium",
    "reportedAt": "2026-12-03T10:00:00Z",
    "nearby": [],
    "reportsNearbyLast30d": 3,
    "reviewerCategory": None,
}
SMOKE = {"category": "smoke", "confidence": 0.8, "needsReview": False, "bestGuess": "smoke", "scores": {"smoke": 0.8}}


def fake_models(monkeypatch, image=(1.0, 0.0), text=(0.0, 1.0)):
    monkeypatch.setattr(vision, "run", lambda url: (dict(SMOKE), list(image)))
    monkeypatch.setattr(text_embedder, "embed_one", lambda t: list(text))


def test_all_five_agents_run_in_order(monkeypatch):
    fake_models(monkeypatch)
    out = pipeline.run(REQUEST)
    assert [s["agent"] for s in out["runLog"]] == ["intake", "vision", "duplicate", "priority", "recommendation"]
    assert all(s["ok"] for s in out["runLog"])
    assert all(isinstance(s["ms"], int) for s in out["runLog"])


def test_state_flows_from_agent_to_agent(monkeypatch):
    fake_models(monkeypatch)
    out = pipeline.run(REQUEST)
    assert "[PHONE]" in out["intake"]["maskedDescription"]
    assert out["priority"]["basedOnCategory"] == "smoke"           # from vision
    assert out["priority"]["band"] == "High"                         # 0.79, see test_priority
    assert out["recommendation"]["entryKey"].startswith("smoke")
    assert out["embeddings"] == {"image": [1.0, 0.0], "text": [0.0, 1.0]}


def test_duplicate_found_from_nearby_embeddings(monkeypatch):
    fake_models(monkeypatch)
    near = {"incidentId": "orig", "distanceM": 30, "reportedAt": "2026-12-03T09:00:00Z",
            "imageEmbedding": [1.0, 0.0], "textEmbedding": [1.0, 0.0]}
    out = pipeline.run({**REQUEST, "nearby": [near]})
    assert out["duplicate"]["isDuplicate"] is True and out["duplicate"]["matchId"] == "orig"


def test_reviewer_category_overrides_the_ai(monkeypatch):
    fake_models(monkeypatch)
    out = pipeline.run({**REQUEST, "reviewerCategory": "sewage"})
    assert out["priority"]["basedOnCategory"] == "sewage"
    assert out["recommendation"]["basedOnCategory"] == "sewage"
    assert out["vision"]["category"] == "smoke"  # the AI's own answer is kept


def test_one_failing_agent_never_stops_the_others(monkeypatch):
    fake_models(monkeypatch)

    def boom(*a, **k):
        raise ValueError("priority exploded")
    monkeypatch.setattr(pipeline.priority, "run", boom)
    out = pipeline.run(REQUEST)
    step = next(s for s in out["runLog"] if s["agent"] == "priority")
    assert step["ok"] is False and "exploded" in step["error"]
    assert out["priority"] is None
    assert out["recommendation"] is not None


def test_without_models_the_pipeline_still_answers():
    # No CLIP or MiniLM loaded in tests: vision falls back, duplicate uses photos only
    out = pipeline.run(REQUEST)
    assert out["vision"]["needsReview"] is True
    dup_step = next(s for s in out["runLog"] if s["agent"] == "duplicate")
    assert dup_step["ok"] is True and "photo similarity only" in dup_step["notes"]
    assert out["priority"]["basedOnCategory"] == "uncertain"
    assert out["recommendation"]["retrieval"] == "keyword"
