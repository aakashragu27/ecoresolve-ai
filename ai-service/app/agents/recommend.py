"""Agent 5 · Recommendation (FR-14): retrieval from a curated knowledge base (RAG).

No text is generated, so nothing can be made up: the agent only *chooses* one
of the 30-40 entries in knowledge_base/kb.json and returns its department,
precautions and action steps together with that entry's source.

How it chooses:
1. Category filter: only entries of the report's category (the reviewer's
   correction wins over the AI's). For "uncertain", all categories are searched.
2. Semantic search: the description's MiniLM vector is compared with every
   entry's vector (ChromaDB or the in-memory store, see app/kb_store.py), and
   the closest entry wins.
3. Without the text model (tests, LOAD_MODELS=0) it falls back to word overlap,
   so a recommendation is still returned.
"""
import re

from app import kb_store
from app.agents import text_embedder

UNCERTAIN = "uncertain"
WORD_RE = re.compile(r"[a-z]+")

_entries: dict[str, dict] = {}
_store = None
_mode = "not loaded"  # "chroma", "memory" or "keyword"


def load(entries: list[dict] | None = None) -> str:
    """Read kb.json and build the vector store. Returns the mode in use."""
    global _entries, _store, _mode
    entries = entries if entries is not None else kb_store.load_entries()
    _entries = {e["key"]: e for e in entries}
    if text_embedder.is_loaded():
        store = kb_store.make_store()
        vectors = text_embedder.embed([kb_store.entry_text(e) for e in entries])
        store.add([e["key"] for e in entries], vectors, [{"category": e["category"]} for e in entries])
        _store, _mode = store, store.name
    else:
        _store, _mode = None, "keyword"
    return _mode


def mode() -> str:
    return _mode


def entry_count() -> int:
    return len(_entries)


def _words(text: str) -> set[str]:
    return {w for w in WORD_RE.findall(text.lower()) if len(w) > 2}


def keyword_search(description: str, category: str | None, k: int) -> list[tuple[str, float]]:
    """Fallback ranking: share of the description's words found in the entry."""
    query = _words(description)
    scored = []
    for key, e in _entries.items():
        if category and e["category"] != category:
            continue
        words = _words(kb_store.entry_text(e))
        scored.append((key, len(query & words) / max(len(query), 1)))
    return sorted(scored, key=lambda r: -r[1])[:k]


def run(category: str, description: str, text_embedding: list[float], top_k: int = 3) -> dict:
    """Agent entry point. Output matches the "recommendation" key of the /analyze contract."""
    if not _entries:
        raise RuntimeError("Knowledge base is not loaded")

    search_category = None if category == UNCERTAIN else category
    if _store is not None and text_embedding:
        hits, retrieval = _store.query(text_embedding, top_k, search_category), _mode
    else:
        hits, retrieval = keyword_search(description, search_category, top_k), "keyword"
    if not hits and search_category:  # a category with no entries: search them all
        hits = keyword_search(description, None, top_k)
    if not hits:
        raise RuntimeError("No knowledge-base entry found")

    best = _entries[hits[0][0]]
    return {
        "department": best["department"],
        "precautions": best["precautions"],
        "actionSteps": best["actionSteps"],
        "sources": [{"title": best["source"]["title"], "url": best["source"]["url"]}],
        # For the reviewer and the AgentRun log: which entry, how close, how found
        "entryKey": best["key"],
        "entryTitle": best["title"],
        "matchScore": round(hits[0][1], 3),
        "retrieval": retrieval,
        "basedOnCategory": category,
        "alternatives": [h[0] for h in hits[1:]],
    }
