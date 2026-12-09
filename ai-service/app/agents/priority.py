"""Agent 4 · Priority (FR-13, NFR-06).

A transparent weighted sum, so every number can be explained:

    score = sum(weight x value) over 4 factors, each value 0..1, weights sum to 1

    issueSeverity      CATEGORY_SEVERITY[category]
    sensitiveLocation  highest SENSITIVE_LOCATION_SCORES of the ticked boxes (0 if none)
    affectedArea       AFFECTED_AREA_SCORES[small|medium|large]
    recurrence         min(reportsNearbyLast30d / RECURRENCE_SATURATION, 1)

Band: High >= 0.70, Medium >= 0.40, otherwise Low. All numbers live in
config.py. Pure Python, fully covered by tests/test_priority.py.
"""
from app import config


def band_for(score: float) -> str:
    if score >= config.PRIORITY_HIGH:
        return "High"
    if score >= config.PRIORITY_MEDIUM:
        return "Medium"
    return "Low"


def factor_values(category: str, sensitive_locations: list[str], affected_area: str,
                  reports_nearby_30d: int) -> dict[str, float]:
    return {
        "issueSeverity": config.CATEGORY_SEVERITY.get(category, config.CATEGORY_SEVERITY["uncertain"]),
        "sensitiveLocation": max((config.SENSITIVE_LOCATION_SCORES.get(s, 0.0) for s in sensitive_locations),
                                 default=0.0),
        "affectedArea": config.AFFECTED_AREA_SCORES.get(affected_area, 0.0),
        "recurrence": min(max(reports_nearby_30d, 0) / config.RECURRENCE_SATURATION, 1.0),
    }


def run(category: str, sensitive_locations: list[str], affected_area: str,
        reports_nearby_30d: int) -> dict:
    """Agent entry point. Output matches the "priority" key of the /analyze contract."""
    values = factor_values(category, sensitive_locations, affected_area, reports_nearby_30d)
    factors = []
    for name, weight in config.PRIORITY_WEIGHTS.items():
        value = values[name]
        factors.append({"name": name, "value": round(value, 3), "weight": weight,
                        "contribution": round(value * weight, 3)})
    score = round(sum(f["value"] * f["weight"] for f in factors), 3)
    return {"score": score, "band": band_for(score), "factors": factors, "basedOnCategory": category}
