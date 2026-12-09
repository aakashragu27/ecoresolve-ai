"""Vector store for the knowledge base (agent 5).

knowledge_base/kb.json is the source of truth (30-40 curated entries). At
startup each entry is embedded with MiniLM and put in a vector store:

- ChromaDB (EphemeralClient, cosine space) when it can be imported. That is
  the case on the Linux host.
- MemoryStore otherwise: the same cosine search in plain Python. Used on
  Windows, where Smart App Control blocks ChromaDB's gRPC DLL (issues log #7),
  and in the tests. With 40 entries the results are identical.

Both stores have the same two methods, add() and query(), so agent 5 does not
know which one it is using.
"""
import json
import logging
from pathlib import Path

from app import config
from app.agents.text_embedder import cosine

log = logging.getLogger("ecoresolve.ai")

REQUIRED_FIELDS = ("key", "category", "title", "precautions", "department", "actionSteps", "source")


# ---------- kb.json ----------
def validate_entry(e: dict) -> list[str]:
    """Same rules as the KnowledgeEntry Mongoose model. Empty list = valid."""
    problems = [f"missing {f}" for f in REQUIRED_FIELDS if not e.get(f)]
    if problems:
        return problems
    if e["category"] not in config.CATEGORY_SEVERITY:
        problems.append(f"unknown category {e['category']}")
    if not 2 <= len(e["precautions"]) <= 5:
        problems.append("precautions must have 2 to 5 items")
    if not 3 <= len(e["actionSteps"]) <= 6:
        problems.append("actionSteps must have 3 to 6 items")
    if not (e["source"].get("title") and e["source"].get("url")):
        problems.append("source needs a title and a url")
    return problems


def load_entries(path: Path = config.KB_PATH) -> list[dict]:
    entries = json.loads(Path(path).read_text(encoding="utf-8"))
    keys = set()
    for e in entries:
        problems = validate_entry(e)
        if e.get("key") in keys:
            problems.append("duplicate key")
        if problems:
            raise ValueError(f"kb.json entry {e.get('key', '?')}: {', '.join(problems)}")
        keys.add(e["key"])
    return entries


def entry_text(e: dict) -> str:
    """The text that represents an entry in the vector store."""
    return (f"{e['title']}. {e['category'].replace('_', ' ')}. "
            f"{' '.join(e['precautions'])} {' '.join(e['actionSteps'])}")


# ---------- Stores ----------
class MemoryStore:
    name = "memory"

    def __init__(self):
        self.rows: list[tuple[str, list[float], dict]] = []

    def add(self, ids, embeddings, metadatas):
        self.rows.extend(zip(ids, embeddings, metadatas))

    def query(self, embedding, k, category=None) -> list[tuple[str, float]]:
        scored = [(i, cosine(embedding, v) or 0.0) for i, v, m in self.rows
                  if category is None or m["category"] == category]
        return sorted(scored, key=lambda r: -r[1])[:k]


class ChromaStore:
    name = "chroma"

    def __init__(self):
        import chromadb  # raises ImportError on Windows with Smart App Control

        client = chromadb.EphemeralClient()
        # embedding_function=None: we pass our own MiniLM vectors
        self.col = client.get_or_create_collection(
            config.KB_COLLECTION, metadata={"hnsw:space": "cosine"}, embedding_function=None)

    def add(self, ids, embeddings, metadatas):
        self.col.add(ids=ids, embeddings=embeddings, metadatas=metadatas)

    def query(self, embedding, k, category=None) -> list[tuple[str, float]]:
        res = self.col.query(query_embeddings=[embedding], n_results=k,
                             where={"category": category} if category else None)
        # Chroma returns cosine distance; similarity = 1 - distance
        return [(i, 1 - d) for i, d in zip(res["ids"][0], res["distances"][0])]


def make_store():
    if config.KB_BACKEND in ("auto", "chroma"):
        try:
            return ChromaStore()
        except Exception as err:
            if config.KB_BACKEND == "chroma":
                raise
            log.warning("ChromaDB unavailable (%s); using the in-memory store", str(err).splitlines()[0])
    return MemoryStore()
