# Project-defined experimental settings. Tuned in week 5, never inside agent code.
import os
from pathlib import Path

from dotenv import load_dotenv

# Reads ai-service/.env locally (HF_TOKEN, LOAD_MODELS). On the host, values come
# from its settings; real environment variables always win over the file.
load_dotenv(Path(__file__).resolve().parents[1] / ".env", override=False)

# ---------- Service ----------
# Set LOAD_MODELS=0 to start without CLIP (fast local runs, CI, tests).
LOAD_MODELS = os.getenv("LOAD_MODELS", "1") != "0"

# ---------- Agent 1 · Intake (FR-10) ----------
DESCRIPTION_MIN_CHARS = 20
DESCRIPTION_MAX_CHARS = 1000
# Replacement tokens for personal data found in descriptions (NFR-04)
MASK_TOKENS = {"email": "[EMAIL]", "phone": "[PHONE]", "id": "[ID]"}

# ---------- Agent 2 · Vision (FR-11) ----------
CLIP_MODEL_ID = "openai/clip-vit-base-patch32"  # 512-number image embeddings
# Below this confidence the incident gets "Needs review" and category "uncertain"
CONFIDENCE_THRESHOLD = 0.45
# Softmax sharpness (CLIP's own value is 100). At 100 CLIP is over-confident: on the
# Wed 2 Dec check, wrong answers still scored 0.70-0.90, so no threshold could catch
# them. 50 kept accuracy the same (20/28) but cut wrong auto-accepted results from
# 7 to 4, sending them to Needs review instead. Re-check with your own photos.
VISION_LOGIT_SCALE = 50
IMAGE_DOWNLOAD_TIMEOUT_S = 15
IMAGE_MAX_BYTES = 6 * 1024 * 1024  # uploads are capped at 5 MB; a little headroom
# Cloudinary resizes on the fly; CLIP only needs 224 px, so 640 px is plenty
CLOUDINARY_RESIZE = "c_limit,w_640"

# Zero-shot prompts. Several phrasings per category are averaged ("prompt
# ensembling"), which is steadier than one prompt. Tune these, not vision.py.
CATEGORY_PROMPTS = {
    "plastic_waste": [
        "a photo of plastic bottles and plastic bags dumped on the ground",
        "a photo of plastic waste littering a street",
        "a photo of a pile of plastic garbage",
        "a photo of plastic litter floating in water",
    ],
    "mixed_waste": [
        "a photo of a large mixed garbage dump",
        "a photo of an overflowing garbage bin on a street",
        "a photo of household waste and food scraps dumped by the road",
        "a photo of construction debris and rubbish piled up",
    ],
    "water_leak": [
        "a photo of a burst water pipe spraying water",
        "a photo of clean water leaking from a pipe onto a road",
        "a photo of a broken water main flooding a street",
        "a photo of a leaking public tap wasting water",
        # Run 1 tuning (own photos): muddy water on a road was read as sewage
        "a photo of a road flooded with muddy brown water from a broken water pipe",
        "a photo of a waterlogged street with brown standing water and traffic",
    ],
    "smoke": [
        "a photo of thick smoke rising from a fire",
        "a photo of garbage being burned in the open",
        "a photo of smoke rising from a burning pile of rubbish",
        # Run 1 tuning (own photos): open flames on a dump were read as plain waste
        "a photo of a garbage dump on fire with orange flames and smoke",
        "a photo of a landfill burning with flames spreading across the waste",
        "a photo of black smoke from a chimney polluting the air",
        "a photo of a smoky haze over buildings",
    ],
    "sewage": [
        "a photo of an overflowing sewage drain",
        # Run 1 tuning: was "dirty black sewage water on a street", which matched any
        # muddy water on a road; sewage is defined by its source and its filth
        "a photo of black, foul sewage water with filth overflowing from a sewer drain",
        "a photo of an open sewer manhole overflowing",
        "a photo of a polluted drain full of dark waste water",
    ],
    "fallen_tree": [
        "a photo of a fallen tree lying across a road",
        "a photo of an uprooted tree lying on its side on the ground",
        "a photo of a large broken tree branch on a street",
        "a photo of a tree fallen on a car or a wall",
        # Run 1 tuning (own photos): clearance work and night scenes scored too low
        "a photo of workers and machines clearing a fallen tree and its branches from a road",
        "a photo of a fallen tree with leafy branches spread across a city road at night",
    ],
}

# Catch-all class: photos that show none of the issues above (a selfie, a clean
# street, a screenshot). Winning it means category "uncertain" + Needs review.
UNCERTAIN_PROMPTS = [
    "a photo of a clean street with no litter",
    # Wed 2 Dec tuning: a road lined with healthy, standing trees scored 0.97 fallen_tree
    "a photo of a road lined with tall healthy standing trees",
    "a photo of a green park with trees and grass",
    "a photo of a person's face",
    "a screenshot of a phone screen or a document",
    "a photo of a room indoors",
    # Run 1 tuning (own photos): a cable under a home appliance scored 0.70 water_leak
    "a close-up photo of electrical wires and cables",
    "a close-up photo of a household appliance or furniture on a floor",
    "a blurry, dark photo where nothing is visible",
]

# ---------- Text embeddings (Duplicate and Recommendation agents) ----------
# all-MiniLM-L6-v2: 384 numbers per text. Loaded with plain transformers + mean
# pooling, so sentence-transformers (and its scipy/scikit-learn DLLs, which Smart
# App Control may block) is not needed. Same vectors as sentence-transformers.
TEXT_MODEL_ID = "sentence-transformers/all-MiniLM-L6-v2"
TEXT_MAX_TOKENS = 256

# ---------- Agent 3 · Duplicate (FR-12) ----------
# The Node API sends only earlier reports within this distance and time window;
# the agent checks both again, so it is correct on its own (and in unit tests).
DUPLICATE_MAX_DISTANCE_M = 100
DUPLICATE_MAX_HOURS = 72
# Inside the window, a report is a likely duplicate if EITHER its photo OR its
# description is at least this similar (cosine) to an earlier report's.
# Starting values from the plan; checked on 20 built pairs on Thu 10 Dec.
DUPLICATE_IMAGE_SIMILARITY = 0.90
DUPLICATE_TEXT_SIMILARITY = 0.80

# ---------- Agent 4 · Priority (FR-13, NFR-06) ----------
# score = sum(weight x value) over the factors below; every value is 0..1 and
# the weights add up to 1, so the score is 0..1. Each factor's contribution is
# returned, which is what "Why High?" shows on the incident page.
PRIORITY_WEIGHTS = {
    "issueSeverity": 0.30,      # how harmful the category is
    "sensitiveLocation": 0.25,  # near a school, hospital, water body or homes
    "affectedArea": 0.25,       # small / medium / large, as the citizen chose
    "recurrence": 0.20,         # other reports within 200 m in the last 30 days
}
# Severity per category, 0..1 (project-defined, explained in report chapter 4)
CATEGORY_SEVERITY = {
    "smoke": 0.90,          # open burning: immediate health risk (air quality)
    "sewage": 0.85,         # disease risk, often near homes
    "fallen_tree": 0.75,    # blocks roads, risk to people and power lines
    "water_leak": 0.70,     # wastes drinking water, damages roads
    "mixed_waste": 0.60,    # attracts pests, may be burned later
    "plastic_waste": 0.50,  # chokes drains, slower harm
    "uncertain": 0.50,      # unknown: middle value until a reviewer decides
}
# Most sensitive location wins when several are ticked; none ticked = 0
SENSITIVE_LOCATION_SCORES = {"hospital": 1.0, "school": 1.0, "water_body": 0.9, "residential": 0.7}
AFFECTED_AREA_SCORES = {"small": 0.3, "medium": 0.6, "large": 1.0}
# This many nearby reports in 30 days (or more) gives the full recurrence value
RECURRENCE_SATURATION = 5
# Bands: High >= 0.70, Medium 0.40-0.69, Low < 0.40
PRIORITY_HIGH = 0.70
PRIORITY_MEDIUM = 0.40

# ---------- Agent 5 · Recommendation (FR-14) ----------
KB_PATH = Path(__file__).resolve().parents[1] / "knowledge_base" / "kb.json"
# "auto": ChromaDB when it can be imported (the Linux host), otherwise an
# in-memory cosine search with the same results (Windows: Smart App Control
# blocks ChromaDB's gRPC DLL, issues log #7). "chroma" or "memory" force one.
KB_BACKEND = os.getenv("KB_BACKEND", "auto")
KB_COLLECTION = "ecoresolve_kb"
# Entries searched; the best one becomes the recommendation
KB_TOP_K = 3

# ---------- Agent 6 · Report (FR-15) ----------
PDF_IMAGE_TIMEOUT_S = 10
# Times in the PDF are shown in Indian Standard Time (UTC+5:30)
REPORT_UTC_OFFSET_MINUTES = 330
REPORT_TZ_LABEL = "IST"
