import os

# Tests never download CLIP: the decision logic is tested with fake scores,
# and the real model is checked with scripts/evaluate_vision.py instead.
os.environ.setdefault("LOAD_MODELS", "0")
