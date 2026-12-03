"""Agent 2 · Vision: decision logic (FR-11) without downloading CLIP."""
import math

import pytest

from app import config
from app.agents import vision


def probs(**kwargs):
    """Fill every class with a small share, then override the given ones."""
    base = {c: 0.0 for c in vision.CLASSES}
    base.update(kwargs)
    return base


def test_there_are_six_categories_plus_uncertain():
    assert vision.CATEGORIES == [
        "plastic_waste", "mixed_waste", "water_leak", "smoke", "sewage", "fallen_tree",
    ]
    assert vision.CLASSES[-1] == "uncertain"


def test_every_category_has_at_least_three_prompts():
    for category, prompts in config.CATEGORY_PROMPTS.items():
        assert len(prompts) >= 3, category
    assert len(config.UNCERTAIN_PROMPTS) >= 3


def test_softmax_sums_to_one_and_keeps_order():
    out = vision.softmax({"a": 30.0, "b": 28.0, "c": 20.0})
    assert math.isclose(sum(out.values()), 1.0)
    assert out["a"] > out["b"] > out["c"]


def test_softmax_does_not_overflow_on_large_logits():
    out = vision.softmax({"a": 1000.0, "b": 999.0})
    assert math.isclose(sum(out.values()), 1.0)


def test_confident_result_keeps_its_category():
    result = vision.decide(probs(plastic_waste=0.71, mixed_waste=0.18, sewage=0.11))
    assert result["category"] == "plastic_waste"
    assert result["confidence"] == 0.71
    assert result["needsReview"] is False
    assert list(result["scores"])[0] == "plastic_waste"  # highest first


def test_below_threshold_is_routed_to_needs_review():
    result = vision.decide(probs(sewage=0.40, water_leak=0.35, mixed_waste=0.25))
    assert result["category"] == "uncertain"
    assert result["needsReview"] is True
    assert result["bestGuess"] == "sewage"  # the reviewer still sees the best guess


def test_exactly_at_threshold_is_accepted():
    result = vision.decide(probs(smoke=0.45, mixed_waste=0.30, uncertain=0.25))
    assert result["category"] == "smoke"
    assert result["needsReview"] is False


def test_catch_all_winning_means_needs_review_even_if_confident():
    result = vision.decide(probs(uncertain=0.80, plastic_waste=0.20))
    assert result["category"] == "uncertain"
    assert result["needsReview"] is True
    assert result["bestGuess"] == "plastic_waste"


@pytest.mark.parametrize("threshold, expected", [(0.30, False), (0.60, True)])
def test_threshold_comes_from_the_argument(threshold, expected):
    result = vision.decide(probs(fallen_tree=0.50, smoke=0.50 - 0.01, uncertain=0.01), threshold)
    assert result["needsReview"] is expected


def test_cloudinary_urls_are_resized_once():
    url = "https://res.cloudinary.com/demo/image/upload/v1/ecoresolve/incidents/abc.jpg"
    once = vision.resized_url(url)
    assert "/image/upload/c_limit,w_640/v1/" in once
    assert vision.resized_url(once) == once


def test_other_urls_are_left_alone():
    assert vision.resized_url("https://placehold.co/640x400") == "https://placehold.co/640x400"


def test_run_without_a_model_raises_a_vision_error():
    if vision.is_loaded():
        pytest.skip("model loaded in this session")
    with pytest.raises(vision.VisionError):
        vision.run("https://placehold.co/640x400")


def test_fallback_always_needs_review():
    result = vision.fallback("timeout")
    assert result["needsReview"] is True
    assert result["category"] == "uncertain"
    assert result["error"] == "timeout"
