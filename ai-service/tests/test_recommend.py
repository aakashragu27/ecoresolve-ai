import pytest

from app import config, kb_store
from app.agents import recommend

ENTRIES = kb_store.load_entries()


def test_knowledge_base_has_30_to_40_valid_entries():
    assert 30 <= len(ENTRIES) <= 40  # load_entries() already validated each one


def test_every_category_has_at_least_three_entries():
    for c in config.CATEGORY_SEVERITY:
        assert sum(e["category"] == c for e in ENTRIES) >= 3, c


def test_every_source_is_an_https_link():
    assert all(e["source"]["url"].startswith("https://") for e in ENTRIES)


def test_validate_entry_reports_problems():
    bad = {**ENTRIES[0], "precautions": ["only one"], "category": "volcano"}
    problems = kb_store.validate_entry(bad)
    assert any("precautions" in p for p in problems)
    assert any("category" in p for p in problems)


def test_recommendation_stays_in_the_category():
    r = recommend.run("sewage", "Black sewage water overflowing from a manhole near homes", [])
    assert r["basedOnCategory"] == "sewage"
    assert r["entryKey"].startswith("sewage")
    assert r["department"] and r["precautions"] and r["actionSteps"]


def test_recommendation_has_a_source():
    r = recommend.run("smoke", "Someone is burning garbage near the bus stop every evening", [])
    assert r["sources"][0]["url"].startswith("https://")


def test_keyword_search_picks_the_closest_entry():
    r = recommend.run("fallen_tree", "A big tree branch fell on the electric power line and wires", [])
    assert r["entryKey"] == "tree-on-power-line-02"
    assert r["retrieval"] == "keyword"


def test_uncertain_searches_all_categories():
    r = recommend.run("uncertain", "Water leaking from a burst pipe flooding the road", [])
    assert r["basedOnCategory"] == "uncertain"
    assert r["entryKey"].startswith("water")


def test_memory_store_ranks_by_cosine_and_filters_category():
    store = kb_store.MemoryStore()
    store.add(["a", "b", "c"], [[1, 0], [0, 1], [0.9, 0.1]],
              [{"category": "smoke"}, {"category": "smoke"}, {"category": "sewage"}])
    assert [i for i, _ in store.query([1, 0], 2)] == ["a", "c"]
    assert [i for i, _ in store.query([1, 0], 2, "smoke")] == ["a", "b"]


def test_empty_knowledge_base_raises(monkeypatch):
    monkeypatch.setattr(recommend, "_entries", {})
    with pytest.raises(RuntimeError):
        recommend.run("smoke", "anything at all here", [])
