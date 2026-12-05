## Run 1: 25 own photos, 3 Dec 2026, threshold 0.45, scale 50
=== Threshold 0.45 on 25 photos ===
Accuracy (final category)       19/25 = 76%
Best-guess accuracy (prompts)   16/20 issue photos = 80%
Sent to Needs review            5/25 = 20%
Wrong but auto-accepted         5/20 accepted = 25%   <- keep this low
Average time per photo          132 ms (CPU, after loading)

Confusion matrix (rows = true, columns = predicted)
              plastic mixed_w water_l   smoke  sewage fallen_ uncerta
plastic_waste       2       1       0       0       0       0       0
mixed_waste         0       3       0       0       0       0       0
water_leak          0       0       1       0       2       0       0
smoke               0       1       0       3       0       0       0
sewage              0       0       0       0       4       0       0
fallen_tree         0       0       0       0       0       2       1
uncertain           0       0       1       0       0       0       4

Per class      precision  recall
plastic_waste       1.00    0.67
mixed_waste         0.60    1.00
water_leak          0.50    0.33
smoke               1.00    0.75
sewage              0.67    1.00
fallen_tree         1.00    0.67
uncertain           0.80    0.80

Threshold sweep: lower = fewer reviews but more wrong auto-accepts
threshold   needs review   wrong auto-accepted   accuracy
  0.30        3 ( 12%)       6                 76%
  0.35        3 ( 12%)       6                 76%
  0.40        3 ( 12%)       6                 76%
  0.45        5 ( 20%)       5                 76%
  0.50        6 ( 24%)       5                 72%
  0.55        7 ( 28%)       5                 68%
  0.60       10 ( 40%)       4                 60%

## Run 2: same 25 photos after prompt tuning, 5 Dec 2026, threshold 0.45, scale 50

Prompt changes (one at a time, each re-run on all 25 photos; kept only if the numbers improved):

| # | Change | Target photo | Result | Kept |
|---|---|---|---|---|
| 1 | fallen_tree: + clearance by workers/machines, + night city road | fallen_tree/Picture3 (0.44, review) | 0.68, correct; other trees also up | Yes |
| 2 | smoke: + dump on fire with flames, + landfill burning | smoke/Picture2 (mixed_waste 0.56) | smoke 0.63; other smoke photos up (0.58 to 0.80, 0.47 to 0.70) | Yes |
| 3a | water_leak: + road flooded with muddy brown water, + waterlogged street | water_leak/Picture2, Picture3 (sewage 0.67, 0.72) | sewage fell to 0.54 / 0.56 but still won | Yes (needed by 3c) |
| 3b | water_leak: drop "clean" from the pipe-leak prompt | same | no change in totals | No (reverted) |
| 3c | sewage: "dirty black sewage water on a street" reworded to "black, foul sewage water with filth overflowing from a sewer drain" | same | Picture3 now water_leak 0.53; all sewage still correct | Yes |
| 3d | catch-all: + close-up of electrical wires and cables, + household appliance or furniture on a floor | uncertain/1000621414 (water_leak 0.70) | water_leak 0.41, now Needs review / uncertain | Yes |

Why 3c: per-prompt similarities showed the old sewage prompt matched *any* muddy water on a street (its best prompt on both water-leak photos, its worst on a real sewage photo).

```
=== Threshold 0.45 on 25 photos ===
Accuracy (final category)       23/25 = 92%
Best-guess accuracy (prompts)   18/20 issue photos = 90%
Sent to Needs review            5/25 = 20%
Wrong but auto-accepted         2/20 accepted = 10%   <- keep this low
Average time per photo          119 ms (CPU, after loading)

Confusion matrix (rows = true, columns = predicted)
              plastic mixed_w water_l   smoke  sewage fallen_ uncerta
plastic_waste       2       1       0       0       0       0       0
mixed_waste         0       3       0       0       0       0       0
water_leak          0       0       2       0       1       0       0
smoke               0       0       0       4       0       0       0
sewage              0       0       0       0       4       0       0
fallen_tree         0       0       0       0       0       3       0
uncertain           0       0       0       0       0       0       5

Per class      precision  recall
plastic_waste       1.00    0.67
mixed_waste         0.75    1.00
water_leak          1.00    0.67
smoke               1.00    1.00
sewage              0.80    1.00
fallen_tree         1.00    1.00
uncertain           1.00    1.00

Threshold sweep: lower = fewer reviews but more wrong auto-accepts
threshold   needs review   wrong auto-accepted   accuracy
  0.30        3 ( 12%)       4                 84%
  0.35        3 ( 12%)       4                 84%
  0.40        4 ( 16%)       3                 88%
  0.45        5 ( 20%)       2                 92%
  0.50        7 ( 28%)       1                 88%
  0.55       10 ( 40%)       1                 76%
  0.60       11 ( 44%)       1                 72%

```

**Still wrong:** water_leak/Picture2 (sewage 0.53): a manhole cover sits in the flooded area, so a burst pipe and a sewer overflow cannot be told apart from the photo; left for Needs review / reviewer correction, not tuned further. plastic_waste/Picture3 (mixed_waste 0.70): not in scope of this round.

**Caution:** these 25 photos were used for tuning, so 92% is optimistic. The honest number comes from the Thu 10 Dec run on about 100 photos, most of them new.
