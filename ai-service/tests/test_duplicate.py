from app import config
from app.agents import duplicate
from app.agents.text_embedder import cosine

NOW = "2026-12-03T10:00:00Z"
IMG = [1.0, 0.0, 0.0]
TXT = [0.0, 1.0, 0.0]


def nearby(**kw):
    base = {"incidentId": "a1", "distanceM": 40, "reportedAt": "2026-12-03T08:00:00Z",
            "imageEmbedding": IMG, "textEmbedding": TXT}
    return {**base, **kw}


def test_cosine_of_identical_vectors_is_one():
    assert abs(cosine([0.3, 0.4], [0.3, 0.4]) - 1) < 1e-9


def test_cosine_of_orthogonal_vectors_is_zero():
    assert cosine([1, 0], [0, 1]) == 0


def test_cosine_is_none_for_missing_or_mismatched_vectors():
    assert cosine([], [1.0]) is None
    assert cosine([1.0, 0.0], [1.0]) is None
    assert cosine([0.0, 0.0], [1.0, 0.0]) is None


def test_hours_between_handles_the_z_suffix():
    assert duplicate.hours_between("2026-12-01T10:00:00Z", "2026-12-03T10:00:00Z") == 48


def test_no_nearby_reports_is_not_a_duplicate():
    r = duplicate.run(IMG, TXT, [], NOW)
    assert r["isDuplicate"] is False and r["matchId"] is None and r["candidatesChecked"] == 0


def test_same_photo_nearby_and_recent_is_a_duplicate():
    r = duplicate.run(IMG, [0.0, 0.0, 1.0], [nearby()], NOW)
    assert r["isDuplicate"] is True
    assert r["matchId"] == "a1"
    assert r["imageSimilarity"] == 1.0
    assert "photo" in r["reason"]


def test_same_description_alone_is_enough():
    r = duplicate.run([0.0, 0.0, 1.0], TXT, [nearby()], NOW)
    assert r["isDuplicate"] is True and "description" in r["reason"]


def test_just_below_both_thresholds_is_not_a_duplicate():
    # Two vectors whose cosine is just under each threshold
    def vec_at(sim):
        return [sim, (1 - sim * sim) ** 0.5, 0.0]
    r = duplicate.run(vec_at(config.DUPLICATE_IMAGE_SIMILARITY - 0.01),
                      vec_at(config.DUPLICATE_TEXT_SIMILARITY - 0.01),
                      [nearby(imageEmbedding=[1.0, 0.0, 0.0], textEmbedding=[1.0, 0.0, 0.0])], NOW)
    assert r["isDuplicate"] is False
    assert r["candidatesChecked"] == 1
    assert r["distanceM"] == 40  # the nearest candidate is still reported


def test_too_far_away_is_ignored():
    r = duplicate.run(IMG, TXT, [nearby(distanceM=config.DUPLICATE_MAX_DISTANCE_M + 1)], NOW)
    assert r["isDuplicate"] is False and r["candidatesChecked"] == 0


def test_older_than_72_hours_is_ignored():
    r = duplicate.run(IMG, TXT, [nearby(reportedAt="2026-11-30T09:00:00Z")], NOW)
    assert r["candidatesChecked"] == 0


def test_a_later_report_cannot_be_the_original():
    r = duplicate.run(IMG, TXT, [nearby(reportedAt="2026-12-03T11:00:00Z")], NOW)
    assert r["candidatesChecked"] == 0


def test_missing_embeddings_never_match():
    r = duplicate.run([], [], [nearby()], NOW)
    assert r["isDuplicate"] is False and r["imageSimilarity"] is None


def test_the_strongest_match_wins_over_the_closest():
    weak = nearby(incidentId="close", distanceM=5, imageEmbedding=[0.0, 0.0, 1.0], textEmbedding=[0.0, 0.0, 1.0])
    strong = nearby(incidentId="far", distanceM=90)
    assert duplicate.run(IMG, TXT, [weak, strong], NOW)["matchId"] == "far"
