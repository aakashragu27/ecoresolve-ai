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