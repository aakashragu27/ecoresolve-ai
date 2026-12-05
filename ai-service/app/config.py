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

# ---------- Agent 3 · Duplicate: starting thresholds from the plan ----------
DUPLICATE_MAX_DISTANCE_M = 100
DUPLICATE_MAX_HOURS = 72
DUPLICATE_IMAGE_SIMILARITY = 0.90
DUPLICATE_TEXT_SIMILARITY = 0.80

# ---------- Agent 4 · Priority bands: High >= 0.70, Medium 0.40-0.69, Low < 0.40 ----------
PRIORITY_HIGH = 0.70
PRIORITY_MEDIUM = 0.40
