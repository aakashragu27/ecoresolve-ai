import logging
import time
from contextlib import asynccontextmanager
from typing import Literal

from fastapi import FastAPI
from pydantic import BaseModel, Field

from app import config
from app.agents import intake, vision

log = logging.getLogger("ecoresolve.ai")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    # Load CLIP once at startup (a few seconds), not on the first citizen's request
    if config.LOAD_MODELS:
        try:
            started = time.perf_counter()
            vision.load_model()
            log.warning("CLIP loaded in %.1f s", time.perf_counter() - started)
        except Exception as err:  # the service still starts; vision falls back (FR-19)
            log.error("Could not load CLIP: %s", err)
    yield


app = FastAPI(title="EcoResolve AI service", version="0.2.0", lifespan=lifespan)


# ---------- Request contract (sent by the Node API) ----------
class Location(BaseModel):
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)


class NearbyIncident(BaseModel):
    incidentId: str
    distanceM: float
    reportedAt: str
    imageEmbedding: list[float] = []
    textEmbedding: list[float] = []


class AnalyzeRequest(BaseModel):
    incidentId: str
    description: str = Field(min_length=20, max_length=1000)  # FR-04
    imageUrl: str
    location: Location
    sensitiveLocations: list[Literal["school", "hospital", "water_body", "residential"]] = []
    affectedArea: Literal["small", "medium", "large"]
    reportedAt: str
    nearby: list[NearbyIncident] = []          # within 100 m and 72 h
    reportsNearbyLast30d: int = Field(default=0, ge=0)  # within 200 m and 30 days


def _ms(started: float) -> int:
    return round((time.perf_counter() - started) * 1000)


# ---------- Endpoints ----------
@app.get("/health")
def health():
    return {
        "ok": True,
        "modelsLoaded": vision.is_loaded(),
        "mode": "partial",  # agents 1-2 live; 3-5 stubbed until Thu 3 / Fri 4 Dec
        "agents": {
            "intake": "live",
            "vision": "live" if vision.is_loaded() else "unavailable",
            "duplicate": "stub",
            "priority": "stub",
            "recommendation": "stub",
        },
    }


@app.post("/analyze")
def analyze(req: AnalyzeRequest):
    run_log = []

    # Agent 1 · Intake (live)
    started = time.perf_counter()
    intake_result = intake.run(req.description, req.imageUrl)
    run_log.append({"agent": "intake", "ms": _ms(started), "ok": True,
                    "outputSummary": f"valid={intake_result['valid']}, masked={intake_result['maskedCount']}"})

    # Agent 2 · Vision (live). A failure never fails the request: the result
    # becomes "uncertain" + needsReview and the error is logged (FR-18, FR-19)
    started = time.perf_counter()
    image_embedding: list[float] = []
    try:
        vision_result, image_embedding = vision.run(req.imageUrl)
        run_log.append({"agent": "vision", "ms": _ms(started), "ok": True,
                        "outputSummary": f"{vision_result['category']} {vision_result['confidence']}"})
    except Exception as err:
        vision_result = vision.fallback(str(err))
        run_log.append({"agent": "vision", "ms": _ms(started), "ok": False, "error": str(err)})

    # Agents 3-5: still the fixed stub values. Each is replaced on its plan day;
    # the shape never changes, so the Node API never changes.
    for agent in ("duplicate", "priority", "recommendation"):
        run_log.append({"agent": agent, "ms": 0, "ok": True, "outputSummary": "stub"})

    return {
        "intake": intake_result,
        "vision": vision_result,
        "duplicate": {
            "isDuplicate": False,
            "matchId": None,
            "imageSimilarity": 0.62,
            "textSimilarity": 0.41,
            "distanceM": 42,
        },
        "priority": {
            "score": 0.74,
            "band": "High",
            "factors": [
                {"name": "issueSeverity", "value": 0.5, "weight": 0.30, "contribution": 0.15}
            ],
        },
        "recommendation": {
            "department": "Solid Waste Management",
            "precautions": ["Keep children away from the dump site"],
            "actionSteps": ["Log with the ward office", "Schedule collection"],
            "sources": [{"title": "Source title", "url": "#"}],
        },
        # text: filled by MiniLM with the Duplicate agent on Thu 3 Dec
        "embeddings": {"image": image_embedding, "text": []},
        "runLog": run_log,
    }
