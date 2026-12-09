import pytest

from app import config
from app.agents import priority


def test_weights_add_up_to_one():
    assert sum(config.PRIORITY_WEIGHTS.values()) == pytest.approx(1.0)


def test_every_category_has_a_severity():
    for c in config.CATEGORY_PROMPTS:
        assert 0 <= config.CATEGORY_SEVERITY[c] <= 1
    assert "uncertain" in config.CATEGORY_SEVERITY


@pytest.mark.parametrize("score,band", [(0.70, "High"), (0.95, "High"), (0.69, "Medium"),
                                        (0.40, "Medium"), (0.39, "Low"), (0.0, "Low")])
def test_band_edges(score, band):
    assert priority.band_for(score) == band


def test_worked_example_smoke_near_a_school():
    # 0.9x0.30 + 1.0x0.25 + 0.6x0.25 + (3/5)x0.20 = 0.27 + 0.25 + 0.15 + 0.12 = 0.79
    r = priority.run("smoke", ["school"], "medium", 3)
    assert r["score"] == pytest.approx(0.79)
    assert r["band"] == "High"


def test_worked_example_small_plastic_with_nothing_nearby_is_low():
    # 0.5x0.30 + 0 + 0.3x0.25 + 0 = 0.225
    r = priority.run("plastic_waste", [], "small", 0)
    assert r["score"] == pytest.approx(0.225)
    assert r["band"] == "Low"


def test_contributions_add_up_to_the_score():
    r = priority.run("sewage", ["residential", "water_body"], "large", 2)
    assert sum(f["contribution"] for f in r["factors"]) == pytest.approx(r["score"], abs=0.002)
    assert [f["name"] for f in r["factors"]] == list(config.PRIORITY_WEIGHTS)


def test_most_sensitive_location_wins():
    values = priority.factor_values("sewage", ["residential", "hospital"], "small", 0)
    assert values["sensitiveLocation"] == 1.0


def test_recurrence_saturates():
    assert priority.factor_values("smoke", [], "small", 50)["recurrence"] == 1.0
    assert priority.factor_values("smoke", [], "small", -1)["recurrence"] == 0.0


def test_unknown_category_uses_the_middle_severity():
    assert priority.factor_values("volcano", [], "small", 0)["issueSeverity"] == 0.5


def test_maximum_inputs_give_score_one():
    best = max(config.CATEGORY_SEVERITY, key=config.CATEGORY_SEVERITY.get)
    r = priority.run(best, ["hospital"], "large", config.RECURRENCE_SATURATION)
    assert r["score"] == pytest.approx(config.CATEGORY_SEVERITY[best] * 0.30 + 0.70)
