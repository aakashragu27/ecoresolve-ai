# Vision evaluation photos

Put your own labelled photos here, one folder per true category. The photos are
git-ignored (they can show people, number plates and homes); only this README is committed.

```
eval_images/
  plastic_waste/  mixed_waste/  water_leak/  smoke/
  sewage/         fallen_tree/  uncertain/
```

- **Tue 1 Dec:** about 20 photos, at least 2 per category plus 2–3 in `uncertain/`
  (a selfie, a clean street, a screenshot).
- **Thu 10 Dec:** grow to about 100 (around 14 per category) for the chapter 6 evaluation.

Then run `python scripts/evaluate_vision.py --sweep` from `ai-service/`.
