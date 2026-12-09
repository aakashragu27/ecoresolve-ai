"""Agent 3 · Duplicate (FR-12).

Is this report about the same problem as an earlier one? Three checks:

1. Distance: the earlier report is within DUPLICATE_MAX_DISTANCE_M (100 m).
2. Time: it was reported at most DUPLICATE_MAX_HOURS (72 h) earlier.
3. Similarity: its photo (CLIP vectors) is >= 0.90 similar, OR its description
   (MiniLM vectors) is >= 0.80 similar.

The Node API sends the candidates ("nearby") with their stored embeddings, so
this agent needs no database. It checks distance and time again anyway, so it
is correct on its own. Pure Python: fully covered by tests/test_duplicate.py.
"""
from datetime import datetime

from app import config
from app.agents.text_embedder import cosine


def parse_time(value: str) -> datetime:
    """ISO 8601 with a trailing Z (what JavaScript's toISOString() produces)."""
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def hours_between(earlier: str, later: str) -> float:
    return (parse_time(later) - parse_time(earlier)).total_seconds() / 3600


def _round(x: float | None) -> float | None:
    return None if x is None else round(x, 3)


def run(image_embedding: list[float], text_embedding: list[float],
        nearby: list[dict], reported_at: str) -> dict:
    """Agent entry point. Output matches the "duplicate" key of the /analyze contract."""
    candidates = []
    for n in nearby:
        hours = hours_between(n["reportedAt"], reported_at)
        # Only earlier reports inside the window can be the "original"
        if n["distanceM"] > config.DUPLICATE_MAX_DISTANCE_M or not 0 <= hours <= config.DUPLICATE_MAX_HOURS:
            continue
        img = cosine(image_embedding, n.get("imageEmbedding") or [])
        txt = cosine(text_embedding, n.get("textEmbedding") or [])
        is_match = (img is not None and img >= config.DUPLICATE_IMAGE_SIMILARITY) or \
                   (txt is not None and txt >= config.DUPLICATE_TEXT_SIMILARITY)
        # Rank by the stronger of the two signals, each relative to its threshold
        strength = max((img or 0) / config.DUPLICATE_IMAGE_SIMILARITY,
                       (txt or 0) / config.DUPLICATE_TEXT_SIMILARITY)
        candidates.append({"n": n, "img": img, "txt": txt, "match": is_match,
                           "strength": strength, "hours": hours})

    if not candidates:
        return {"isDuplicate": False, "matchId": None, "imageSimilarity": None,
                "textSimilarity": None, "distanceM": None, "candidatesChecked": 0,
                "reason": "No earlier report within 100 m and 72 h"}

    # A match beats a non-match; then the strongest; then the closest
    best = max(candidates, key=lambda c: (c["match"], c["strength"], -c["n"]["distanceM"]))
    n = best["n"]
    if best["match"]:
        which = "photo" if best["img"] is not None and best["img"] >= config.DUPLICATE_IMAGE_SIMILARITY else "description"
        reason = (f"Same {which} as a report {round(n['distanceM'])} m away, "
                  f"{round(best['hours'])} h earlier")
    else:
        reason = f"{len(candidates)} nearby report(s) checked; none similar enough"
    return {
        "isDuplicate": best["match"],
        "matchId": n["incidentId"] if best["match"] else None,
        "imageSimilarity": _round(best["img"]),
        "textSimilarity": _round(best["txt"]),
        "distanceM": round(n["distanceM"], 1),
        "candidatesChecked": len(candidates),
        "reason": reason,
    }
