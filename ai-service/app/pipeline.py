"""The agent pipeline: one state object passed through agents 1-5.

    state = request fields + one key per agent's output + embeddings + runLog

Each agent reads what it needs from the state and adds its own result.
run_step() times every agent and catches its errors, so one failing agent
never fails the whole analysis (FR-19): it gets a safe fallback result, and
runLog records ok=false with the error (FR-18). The Node API stores runLog
as an AgentRun document.

Agent 6 (Report) is not here: it runs on demand at POST /report/pdf.
"""
import time

from app.agents import duplicate, intake, priority, recommend, text_embedder, vision

UNCERTAIN = "uncertain"


def _ms(started: float) -> int:
    return round((time.perf_counter() - started) * 1000)


def run_step(state: dict, name: str, fn, fallback, summary) -> None:
    started = time.perf_counter()
    step = {"agent": name}
    try:
        state[name] = fn(state)
        step.update(ok=True, outputSummary=summary(state[name]))
    except Exception as err:  # noqa: BLE001 (any agent error is logged, never raised)
        state[name] = fallback(err)
        step.update(ok=False, error=str(err).splitlines()[0][:300])
    step["ms"] = _ms(started)
    if state.get("_notes", {}).get(name):
        step["notes"] = state["_notes"].pop(name)
    state["runLog"].append(step)


def effective_category(state: dict) -> str:
    """A reviewer's correction (FR-16) wins over the AI's category."""
    return state.get("reviewerCategory") or state["vision"].get("category") or UNCERTAIN


# ---------- One function per agent: read the state, return the agent's result ----------
def _intake(state):
    return intake.run(state["description"], state["imageUrl"])


def _vision(state):
    result, state["embeddings"]["image"] = vision.run(state["imageUrl"])
    return result


def _duplicate(state):
    # The description's MiniLM vector is made here; agent 5 reuses it
    text = state["intake"].get("maskedDescription") or state["description"]
    try:
        state["embeddings"]["text"] = text_embedder.embed_one(text)
    except text_embedder.TextEmbedderError as err:
        state["_notes"]["duplicate"] = f"{err}; photo similarity only"
    return duplicate.run(state["embeddings"]["image"], state["embeddings"]["text"],
                         state["nearby"], state["reportedAt"])


def _priority(state):
    return priority.run(effective_category(state), state["sensitiveLocations"],
                        state["affectedArea"], state["reportsNearbyLast30d"])


def _recommendation(state):
    return recommend.run(effective_category(state),
                         state["intake"].get("maskedDescription") or state["description"],
                         state["embeddings"]["text"])


# ---------- Fallbacks: what the contract gets when an agent fails ----------
def _intake_fallback(err):
    # Never pass on unmasked text: the Node API keeps its own copy of the description
    return {"valid": False, "maskedDescription": None, "maskedCount": 0, "maskedTypes": {},
            "errors": [f"Intake failed: {err}"]}


def _duplicate_fallback(err):
    return {"isDuplicate": False, "matchId": None, "imageSimilarity": None,
            "textSimilarity": None, "distanceM": None, "candidatesChecked": 0,
            "reason": f"Duplicate check failed: {err}"}


def _priority_fallback(_err):
    return None  # no score is better than a wrong one; the reviewer can re-run


def _recommendation_fallback(_err):
    return None


def run(request: dict) -> dict:
    """Run agents 1-5 on one report. Returns the /analyze response."""
    started = time.perf_counter()
    state = {**request, "embeddings": {"image": [], "text": []}, "runLog": [], "_notes": {}}

    run_step(state, "intake", _intake, _intake_fallback,
             lambda r: f"valid={r['valid']}, masked={r['maskedCount']}")
    run_step(state, "vision", _vision, lambda err: vision.fallback(str(err)),
             lambda r: f"{r['category']} {r['confidence']}" + (" (needs review)" if r["needsReview"] else ""))
    run_step(state, "duplicate", _duplicate, _duplicate_fallback,
             lambda r: f"duplicate={r['isDuplicate']}, checked={r['candidatesChecked']}")
    run_step(state, "priority", _priority, _priority_fallback,
             lambda r: f"{r['band']} {r['score']}")
    run_step(state, "recommendation", _recommendation, _recommendation_fallback,
             lambda r: f"{r['entryKey']} via {r['retrieval']} ({r['matchScore']})")

    return {
        "intake": state["intake"],
        "vision": state["vision"],
        "duplicate": state["duplicate"],
        "priority": state["priority"],
        "recommendation": state["recommendation"],
        "embeddings": state["embeddings"],
        "runLog": state["runLog"],
        "totalMs": _ms(started),
    }
