"""Check the knowledge base and try the Recommendation agent on sample reports.

    python scripts/check_kb.py            # validate kb.json, counts per category
    python scripts/check_kb.py --search   # also load MiniLM, build the vector
                                          # store (ChromaDB on Linux) and run queries

Run after every edit to knowledge_base/kb.json. The same file is loaded into
MongoDB's knowledgeentries collection by `npm run kb:load` in server/.
"""
import argparse
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app import kb_store  # noqa: E402
from app.agents import recommend, text_embedder  # noqa: E402

SAMPLES = [
    ("smoke", "Someone is burning plastic and tyres behind the market, black smoke everywhere"),
    ("sewage", "Manhole overflowing on our street for two days, very bad smell"),
    ("fallen_tree", "Big tree fell on the electric wires after the storm"),
    ("water_leak", "Drinking water pipe burst near the junction, water flowing on the road"),
    ("mixed_waste", "Hospital waste with syringes dumped next to the bin"),
    ("plastic_waste", "Plastic bags blocking the canal near the bridge"),
    ("uncertain", "Lots of mosquitoes, stagnant water in old tyres on the empty plot"),
]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--search", action="store_true", help="load MiniLM and run sample queries")
    args = parser.parse_args()

    entries = kb_store.load_entries()  # raises with the entry key if anything is invalid
    print(f"kb.json: {len(entries)} valid entries")
    for cat, n in sorted(Counter(e["category"] for e in entries).items()):
        print(f"  {cat:15} {n}")

    if args.search:
        print("Loading MiniLM ...")
        text_embedder.load_model()
    print(f"Retrieval mode: {recommend.load(entries)}\n")
    for cat, text in SAMPLES:
        emb = text_embedder.embed_one(text) if text_embedder.is_loaded() else []
        r = recommend.run(cat, text, emb)
        print(f"[{cat}] {text}\n   -> {r['entryKey']} ({r['matchScore']}) {r['department']}; "
              f"next: {', '.join(r['alternatives'])}")


if __name__ == "__main__":
    main()
