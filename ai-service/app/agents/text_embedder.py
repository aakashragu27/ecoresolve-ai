"""Text embeddings with all-MiniLM-L6-v2 (384 numbers per text).

Used by agent 3 (Duplicate: are two descriptions about the same thing?) and
agent 5 (Recommendation: which knowledge-base entry fits this report?).

Loaded with plain `transformers` and mean pooling, which is exactly what the
sentence-transformers library does for this model, without its extra native
dependencies. Like CLIP, the model is loaded once at startup (see main.py);
cosine() below is plain Python, so the tests need no model.
"""
import math

from app import config


class TextEmbedderError(Exception):
    """Raised when the model is not loaded."""


# ---------- Pure helper (unit-tested) ----------
def cosine(a: list[float], b: list[float]) -> float | None:
    """Cosine similarity of two vectors, or None if either is missing or sizes differ."""
    if not a or not b or len(a) != len(b):
        return None
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    if na == 0 or nb == 0:
        return None
    return dot / (na * nb)


# ---------- MiniLM wrapper ----------
class MiniLM:
    def __init__(self, model_id: str = config.TEXT_MODEL_ID):
        import torch
        from transformers import AutoModel, AutoTokenizer

        self.torch = torch
        self.tokenizer = AutoTokenizer.from_pretrained(model_id)
        self.model = AutoModel.from_pretrained(model_id).eval()

    def embed(self, texts: list[str]):
        """Return a (n, 384) tensor of unit-length vectors."""
        inputs = self.tokenizer(texts, padding=True, truncation=True,
                                max_length=config.TEXT_MAX_TOKENS, return_tensors="pt")
        with self.torch.no_grad():
            tokens = self.model(**inputs).last_hidden_state  # (n, tokens, 384)
        # Mean pooling: average the token vectors, ignoring padding tokens
        mask = inputs["attention_mask"].unsqueeze(-1).float()
        mean = (tokens * mask).sum(dim=1) / mask.sum(dim=1).clamp(min=1e-9)
        return mean / mean.norm(dim=-1, keepdim=True)


_model: MiniLM | None = None


def load_model() -> None:
    global _model
    if _model is None:
        _model = MiniLM()


def is_loaded() -> bool:
    return _model is not None


def embed(texts: list[str]) -> list[list[float]]:
    """Embed several texts. Raises TextEmbedderError if the model is not loaded."""
    if _model is None:
        raise TextEmbedderError("Text model (MiniLM) is not loaded")
    return [[round(float(x), 5) for x in row] for row in _model.embed(texts)]


def embed_one(text: str) -> list[float]:
    return embed([text])[0]
