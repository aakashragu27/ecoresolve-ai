import os

# Tests never download CLIP or MiniLM: the decision logic is tested with fake
# scores and vectors, and the real models are checked with the scripts in
# scripts/ instead.
os.environ.setdefault("LOAD_MODELS", "0")
os.environ.setdefault("KB_BACKEND", "memory")

import pytest  # noqa: E402

from app.agents import recommend  # noqa: E402


@pytest.fixture(autouse=True, scope="session")
def knowledge_base():
    # The TestClient does not run the startup hook, so load kb.json here.
    # Without MiniLM this is the keyword mode.
    recommend.load()
    yield
