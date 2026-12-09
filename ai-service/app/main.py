import logging
import time
from contextlib import asynccontextmanager
from typing import Literal

from fastapi import FastAPI, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel, ConfigDict, Field

from app import config, pipeline
from app.agents import recommend, report, text_embedder, vision

log = logging.getLogger("ecoresolve.ai")

Category = Literal["plastic_waste", "mixed_waste", "water_leak", "smoke", "sewage", "fallen_tree", "uncertain"]


def _load(name: str, fn) -> None:
    try:
        started = time.perf_counter()
        fn()
        log.warning("%s loaded in %.1f s", name, time.perf_counter() - started)
    except Exception as err:  # the service still starts; the agent falls back (FR-19)
        log.error("Could not load %s: %s", name, err)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    # Load the models once at startup (seconds), not on the first citizen's request
    if config.LOAD_MODELS:
        _load("CLIP", vision.load_model)
        _load("MiniLM", text_embedder.load_model)
    # The knowledge base loads either way: with MiniLM it is a vector search
    # (ChromaDB or in-memory), without it a keyword search
    _load("Knowledge base", recommend.load)
    yield


app = FastAPI(title="EcoResolve AI service", version="1.0.0", lifespan=lifespan)


# ---------- Request contract (sent by the Node API) ----------
class Location(BaseModel):
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)


class NearbyIncident(BaseModel):
    incidentId: str
    distanceM: float = Field(ge=0)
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
    # Set on a re-run after a reviewer corrected the category (FR-16): priority
    # and recommendation then use it instead of the AI's category
    reviewerCategory: Category | None = None


class ReportRequest(BaseModel):
    # The incident exactly as GET /api/incidents/:id returns it; the PDF reads
    # only the fields it needs, so extra fields are allowed
    model_config = ConfigDict(extra="allow")
    incident: dict
    statusHistory: list[dict] = []


# ---------- Endpoints ----------
@app.get("/health")
def health():
    return {
        "ok": True,
        "modelsLoaded": vision.is_loaded() and text_embedder.is_loaded(),
        "agents": {
            "intake": "live",
            "vision": "live" if vision.is_loaded() else "unavailable",
            "duplicate": "live" if text_embedder.is_loaded() else "photo only",
            "priority": "live",
            "recommendation": recommend.mode(),  # chroma | memory | keyword
            "report": "live",
        },
        "knowledgeBaseEntries": recommend.entry_count(),
    }


@app.post("/analyze")
def analyze(req: AnalyzeRequest):
    """Agents 1-5. Always 200 for a valid request: failures are in runLog."""
    return pipeline.run(req.model_dump())


def recommendation_for_pdf(incident: dict) -> dict | None:
    """FR-14 in the PDF when the stored analysis has no recommendation (the AI run
    failed or is still pending): agent 5 retrieves one from the knowledge base now.
    Category: the reviewer's correction, else the AI's category or best guess, else
    "uncertain" (searches every category). Returns None if nothing can be found."""
    ai = incident.get("ai") or {}
    category = (incident.get("reviewerCategory") or ai.get("category") or ai.get("bestGuess")
                or recommend.UNCERTAIN)
    description = incident.get("description") or ""
    try:
        embedding = text_embedder.embed_one(description) if text_embedder.is_loaded() else []
    except Exception:  # noqa: BLE001 (falls back to the keyword search)
        embedding = []
    try:
        rec = recommend.run(category, description, embedding)
    except Exception as err:  # noqa: BLE001
        log.warning("No recommendation for the PDF: %s", err)
        return None
    return {**rec, "retrievedForPdf": True}


@app.post("/report/pdf")
def report_pdf(req: ReportRequest):
    """Agent 6: the incident as a PDF (FR-15)."""
    if not req.incident.get("_id"):
        raise HTTPException(status_code=422, detail="incident._id is required")
    incident = req.incident
    if not ((incident.get("ai") or {}).get("recommendation") or {}).get("department"):
        rec = recommendation_for_pdf(incident)
        if rec:
            incident = {**incident, "ai": {**(incident.get("ai") or {}), "recommendation": rec}}
    try:
        pdf = report.build_pdf(incident, req.statusHistory)
    except Exception as err:
        log.exception("PDF failed")
        raise HTTPException(status_code=500, detail=f"Could not build the PDF: {err}") from err
    name = f"incident-{report.short_id(req.incident['_id'])}.pdf"
    return Response(pdf, media_type="application/pdf",
                    headers={"Content-Disposition": f'attachment; filename="{name}"'})
