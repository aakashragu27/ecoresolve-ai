"""Agent 2 · Vision (FR-11, NFR-06).

Zero-shot image classification with CLIP ViT-B/32. CLIP turns an image and a
sentence into vectors in the same space; the closer they are, the better the
sentence describes the image. Each category has several prompts in config.py;
their vectors are averaged into one vector per category ("prompt ensembling").

The image is compared with all 6 categories plus a catch-all "uncertain" class,
and a softmax turns the similarities into scores that add up to 1. If the best
score is below config.CONFIDENCE_THRESHOLD (0.45), or the catch-all wins, the
category becomes "uncertain" and needsReview is set, so a reviewer decides.

The same image vector (512 numbers) is returned for the Duplicate agent (Thu 3).

The model is loaded once at startup (see main.py). The decision logic below is
plain Python, so tests/test_vision.py covers it without downloading CLIP.
"""
import io
import math
import re

import httpx

from app import config

UNCERTAIN = "uncertain"
CATEGORIES = list(config.CATEGORY_PROMPTS)  # the 6 real categories
CLASSES = CATEGORIES + [UNCERTAIN]          # what the softmax runs over


class VisionError(Exception):
    """Raised when the image cannot be fetched or the model is not ready."""


# ---------- Pure helpers (unit-tested) ----------
def softmax(logits: dict[str, float]) -> dict[str, float]:
    peak = max(logits.values())  # subtract the max so exp() never overflows
    exps = {k: math.exp(v - peak) for k, v in logits.items()}
    total = sum(exps.values())
    return {k: v / total for k, v in exps.items()}


def decide(probs: dict[str, float], threshold: float = config.CONFIDENCE_THRESHOLD) -> dict:
    """Turn per-class probabilities into the contract's "vision" object."""
    top = max(probs, key=probs.get)
    confidence = probs[top]
    best_guess = max((c for c in probs if c != UNCERTAIN), key=probs.get)
    needs_review = top == UNCERTAIN or confidence < threshold
    return {
        "category": UNCERTAIN if needs_review else top,
        "confidence": round(confidence, 3),
        "needsReview": needs_review,
        # Highest real category, shown to the reviewer even when uncertain
        "bestGuess": best_guess,
        # Sorted highest first so the incident page can list them in order
        "scores": {k: round(v, 3) for k, v in sorted(probs.items(), key=lambda kv: -kv[1])},
    }


def resized_url(url: str) -> str:
    """Ask Cloudinary for a 640 px copy: faster to download, same result for CLIP."""
    if "res.cloudinary.com" in url and "/image/upload/" in url and config.CLOUDINARY_RESIZE not in url:
        return url.replace("/image/upload/", f"/image/upload/{config.CLOUDINARY_RESIZE}/", 1)
    return url


def fetch_image(url: str):
    """Download an image and return it as an RGB PIL image."""
    from PIL import Image, UnidentifiedImageError

    try:
        res = httpx.get(resized_url(url), timeout=config.IMAGE_DOWNLOAD_TIMEOUT_S,
                        follow_redirects=True, headers={"User-Agent": "image-fetcher/1.0"})
        res.raise_for_status()
    except httpx.HTTPError as err:
        # First line only: short enough for the AgentRun log and the reviewer
        raise VisionError(f"Could not download image: {str(err).splitlines()[0]}") from err
    if not re.match(r"image/", res.headers.get("content-type", "")):
        raise VisionError(f"URL is not an image (content-type {res.headers.get('content-type')})")
    if len(res.content) > config.IMAGE_MAX_BYTES:
        raise VisionError("Image is larger than the allowed size")
    try:
        return Image.open(io.BytesIO(res.content)).convert("RGB")
    except UnidentifiedImageError as err:
        raise VisionError("Image file could not be read") from err


# ---------- CLIP wrapper ----------
class ClipClassifier:
    def __init__(self, model_id: str = config.CLIP_MODEL_ID):
        # Imported here so the rest of the service (and the tests) run without torch
        import torch
        from transformers import CLIPModel, CLIPProcessor

        self.torch = torch
        self.model = CLIPModel.from_pretrained(model_id).eval()
        self.processor = CLIPProcessor.from_pretrained(model_id)
        # CLIP's trained scale is about 100; config uses a softer one (see config.py)
        self.logit_scale = config.VISION_LOGIT_SCALE
        self.class_vectors = self._build_class_vectors()

    @staticmethod
    def _as_tensor(out):
        # transformers 4.x returns a tensor; 5.x may wrap it in an output object
        if hasattr(out, "pooler_output"):
            return out.pooler_output
        return out

    def _normalise(self, t):
        return t / t.norm(dim=-1, keepdim=True)

    def embed_texts(self, texts: list[str]):
        inputs = self.processor(text=texts, return_tensors="pt", padding=True)
        with self.torch.no_grad():
            out = self.model.get_text_features(**inputs)
        return self._normalise(self._as_tensor(out))

    def embed_image(self, image):
        inputs = self.processor(images=image, return_tensors="pt")
        with self.torch.no_grad():
            out = self.model.get_image_features(**inputs)
        return self._normalise(self._as_tensor(out))[0]

    def _build_class_vectors(self):
        prompt_sets = {**config.CATEGORY_PROMPTS, UNCERTAIN: config.UNCERTAIN_PROMPTS}
        vectors = []
        for label in CLASSES:
            mean = self.embed_texts(prompt_sets[label]).mean(dim=0)
            vectors.append(mean / mean.norm())
        return self.torch.stack(vectors)  # shape (7, 512)

    def probabilities(self, image_vector) -> dict[str, float]:
        sims = (self.class_vectors @ image_vector) * self.logit_scale
        return softmax({label: float(s) for label, s in zip(CLASSES, sims)})


# ---------- Model lifecycle ----------
_classifier: ClipClassifier | None = None


def load_model() -> None:
    global _classifier
    if _classifier is None:
        _classifier = ClipClassifier()


def is_loaded() -> bool:
    return _classifier is not None


def classify_image(image, threshold: float = config.CONFIDENCE_THRESHOLD) -> tuple[dict, list[float]]:
    """Classify a PIL image. Returns (vision result, 512-number image embedding)."""
    if _classifier is None:
        raise VisionError("CLIP model is not loaded")
    vector = _classifier.embed_image(image)
    result = decide(_classifier.probabilities(vector), threshold)
    return result, [round(float(x), 5) for x in vector]


def run(image_url: str) -> tuple[dict, list[float]]:
    """Agent entry point: fetch the photo, then classify it."""
    if _classifier is None:
        raise VisionError("CLIP model is not loaded")
    return classify_image(fetch_image(image_url))


def fallback(error: str) -> dict:
    """What the contract gets when vision fails: a reviewer must decide (FR-19)."""
    return {
        "category": UNCERTAIN,
        "confidence": 0.0,
        "needsReview": True,
        "bestGuess": None,
        "scores": {},
        "error": error,
    }
