"""Evaluate and tune the Vision agent on your own labelled photos.

Folder layout (one sub-folder per true category, any file names):

    ai-service/eval_images/
        plastic_waste/   mixed_waste/   water_leak/   smoke/
        sewage/          fallen_tree/   uncertain/   (photos with no issue)

Run from ai-service/ with the venv active:

    python scripts/evaluate_vision.py                  # 0.45 threshold from config.py
    python scripts/evaluate_vision.py --sweep          # also try thresholds 0.30-0.60
    python scripts/evaluate_vision.py --images other_folder --threshold 0.40

It prints one line per photo, accuracy, a confusion matrix and, with --sweep,
how many photos each threshold sends to "Needs review". Results are saved as
CSV in eval_results/ for report chapter 6. Used on Tue 1 Dec (20 photos),
Wed 2 Dec (prompt and threshold tuning) and Thu 10 Dec (about 100 photos).
"""
import argparse
import csv
import sys
import time
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from app import config  # noqa: E402
from app.agents import vision  # noqa: E402

IMAGE_TYPES = {".jpg", ".jpeg", ".png", ".webp"}


def load_dataset(folder: Path) -> list[tuple[Path, str]]:
    items = []
    for sub in sorted(p for p in folder.iterdir() if p.is_dir()):
        if sub.name not in vision.CLASSES:
            print(f"  skipping folder '{sub.name}': not one of {vision.CLASSES}")
            continue
        items += [(f, sub.name) for f in sorted(sub.iterdir()) if f.suffix.lower() in IMAGE_TYPES]
    return items


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--images", default=str(ROOT / "eval_images"))
    parser.add_argument("--threshold", type=float, default=config.CONFIDENCE_THRESHOLD)
    parser.add_argument("--sweep", action="store_true", help="compare thresholds 0.30 to 0.60")
    args = parser.parse_args()

    from PIL import Image

    folder = Path(args.images)
    if not folder.is_dir():
        sys.exit(f"Folder not found: {folder}. Create it with one sub-folder per category.")
    dataset = load_dataset(folder)
    if not dataset:
        sys.exit(f"No images found under {folder}/<category>/")

    print(f"Loading {config.CLIP_MODEL_ID} ...")
    vision.load_model()

    rows = []
    print(f"\n{'file':<34} {'true':<14} {'predicted':<14} {'best guess':<14} conf   ms")
    for path, truth in dataset:
        started = time.perf_counter()
        result, _ = vision.classify_image(Image.open(path).convert("RGB"), args.threshold)
        ms = round((time.perf_counter() - started) * 1000)
        rows.append({
            "file": f"{truth}/{path.name}", "true": truth, "predicted": result["category"],
            "bestGuess": result["bestGuess"], "confidence": result["confidence"],
            "needsReview": result["needsReview"], "ms": ms,
            "top3": "; ".join(f"{k}={v}" for k, v in list(result["scores"].items())[:3]),
            "_scores": result["scores"],  # kept in memory for the sweep, not written to CSV
        })
        mark = "ok " if result["category"] == truth else ("rev" if result["needsReview"] else "XX ")
        print(f"{mark} {rows[-1]['file'][:30]:<30} {truth:<14} {result['category']:<14} "
              f"{result['bestGuess']:<14} {result['confidence']:.2f}  {ms}")

    summarise(rows, args.threshold)
    if args.sweep:
        sweep(rows)

    out_dir = ROOT / "eval_results"
    out_dir.mkdir(exist_ok=True)
    out = out_dir / f"vision-{datetime.now():%Y%m%d-%H%M}.csv"
    with out.open("w", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(fh, fieldnames=[k for k in rows[0] if not k.startswith("_")],
                                extrasaction="ignore")
        writer.writeheader()
        writer.writerows(rows)
    print(f"\nSaved {out.relative_to(ROOT)}")


def summarise(rows: list[dict], threshold: float) -> None:
    n = len(rows)
    correct = sum(r["predicted"] == r["true"] for r in rows)
    # Best real category vs truth on issue photos, ignoring the threshold: how good are the prompts?
    issue_rows = [r for r in rows if r["true"] != "uncertain"]
    guess_correct = sum(r["bestGuess"] == r["true"] for r in issue_rows)
    review = sum(r["needsReview"] for r in rows)
    accepted = [r for r in rows if not r["needsReview"]]
    wrong_accepted = sum(r["predicted"] != r["true"] for r in accepted)
    avg_ms = sum(r["ms"] for r in rows) / n

    print(f"\n=== Threshold {threshold:.2f} on {n} photos ===")
    print(f"Accuracy (final category)       {correct}/{n} = {correct / n:.0%}")
    if issue_rows:
        print(f"Best-guess accuracy (prompts)   {guess_correct}/{len(issue_rows)} issue photos "
              f"= {guess_correct / len(issue_rows):.0%}")
    print(f"Sent to Needs review            {review}/{n} = {review / n:.0%}")
    if accepted:
        print(f"Wrong but auto-accepted         {wrong_accepted}/{len(accepted)} accepted "
              f"= {wrong_accepted / len(accepted):.0%}   <- keep this low")
    print(f"Average time per photo          {avg_ms:.0f} ms (CPU, after loading)")

    labels = [c for c in vision.CLASSES if any(r["true"] == c or r["predicted"] == c for r in rows)]
    short = {c: c[:7] for c in labels}
    print("\nConfusion matrix (rows = true, columns = predicted)")
    print(" " * 14 + " ".join(f"{short[c]:>7}" for c in labels))
    for t in labels:
        counts = [sum(r["true"] == t and r["predicted"] == p for r in rows) for p in labels]
        print(f"{t:<14}" + " ".join(f"{c:>7}" for c in counts))

    print("\nPer class      precision  recall")
    for c in labels:
        tp = sum(r["true"] == c and r["predicted"] == c for r in rows)
        pred = sum(r["predicted"] == c for r in rows)
        true = sum(r["true"] == c for r in rows)
        p = f"{tp / pred:.2f}" if pred else "  - "
        rc = f"{tp / true:.2f}" if true else "  - "
        print(f"{c:<14} {p:>9}  {rc:>6}")


def sweep(rows: list[dict]) -> None:
    """Replay the decision at several thresholds using each photo's stored scores."""
    n = len(rows)
    print("\nThreshold sweep: lower = fewer reviews but more wrong auto-accepts")
    print("threshold   needs review   wrong auto-accepted   accuracy")
    for t in [0.30, 0.35, 0.40, 0.45, 0.50, 0.55, 0.60]:
        decided = [(vision.decide(r["_scores"], t), r["true"]) for r in rows]
        review = sum(d["needsReview"] for d, _ in decided)
        wrong = sum((not d["needsReview"]) and d["category"] != truth for d, truth in decided)
        correct = sum(d["category"] == truth for d, truth in decided)
        print(f"  {t:.2f}      {review:>3} ({review / n:>4.0%})     {wrong:>3}                 {correct / n:.0%}")


if __name__ == "__main__":
    main()
