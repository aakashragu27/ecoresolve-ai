# M5 check 3/4 · PDF "Duplicate" row: analysis, fix and redeploy

15 Dec 2026 · issues log #13 · branch `fix/pdf-duplicate-label` · deploys **only** the AI service (Cloud Run)

## 1. Verdict

**The Report agent's data is correct, but its wording was a real usability defect, so it is fixed.**

| Question | Answer |
|---|---|
| Does the PDF show the wrong duplicate result? | **No.** It shows exactly what agent 3 stored in Atlas, the same field the web page reads (`ai.duplicate.isDuplicate`) |
| Why did both PDFs say "No similar report nearby"? | Both are the PDF of the **original** report **#C71C0B**, downloaded twice. The duplicate report **#C71C0E**'s PDF was never downloaded |
| Why did it look like the status was "Duplicate"? | The row label was a bold **Duplicate**, and "Duplicate" is also one of the 7 statuses, shown in the same PDF under *Summary → Status* and in *Status history*. A reader takes it as the status |
| Is M5 check 3 failing? | **No, it passes.** The web page of #C71C0E shows "Likely duplicate of an earlier report (nearest 0 m)" |

### Evidence (Atlas, read-only query of the newest incidents)

| Incident | Role in check 3 | `isDuplicate` | `matchId` | Priority score | Recurrence value |
|---|---|---|---|---|---|
| **#C71C0B**, 14 Dec 21:50 IST | first report | `false` ("No earlier report within 100 m and 72 h") | – | **0.735** | **0.40** |
| **#C71C0E**, 14 Dec 21:51 IST | same photo again | `true` ("Same photo as a report 0 m away, 0 h earlier") | #C71C0B | 0.775 | 0.60 |

Both screenshot PDFs show score **0.735** and recurrence **0.40**, which match only #C71C0B. Their file names also say so: `incident-C71C0B.pdf` and `incident-C71C0B (1).pdf` (the browser adds "(1)" when the same file is downloaded twice). The file name always carries the incident's short id.

### Requirements check

| Requirement | What it asks | Before | After |
|---|---|---|---|
| FR-12 | Duplicate agent flags a likely duplicate and links the original | ✅ data correct | ✅ the PDF also names the original (#C71C0B) and the reason |
| FR-15 | Download a PDF incident report | ✅ | ✅ |
| NFR-01 Usability | Clear to a citizen | ❌ the label reads like a status | ✅ |
| NFR-06 Explainability | AI results explain themselves | partial: no reason in the PDF | ✅ agent 3's reason is printed |

## 2. What was changed

The change is in the Python AI service only. The Node API and the React client are unchanged.

| File | Change |
|---|---|
| `ai-service/app/agents/report.py` | New `DUPLICATE_LABEL = "Duplicate check"` and a pure helper `duplicate_text(incident)`; `build_pdf()` uses them instead of the inline `if/else` |
| `ai-service/tests/test_report.py` | 4 new tests: the label is not a status name; original report; likely duplicate (the real #C71C0B/#C71C0E pair); missing id/distance never prints "None" |
| `docs/issues-log.md` | Entry **#13** (symptom, cause, fix, lesson) |
| `docs/progress/m5-check3-pdf-duplicate-fix.md` | This file |

### PDF text, before and after

| Report | Before | After |
|---|---|---|
| Original (#C71C0B) | **Duplicate**   No similar report nearby | **Duplicate check**   Not a duplicate - No earlier report within 100 m and 72 h |
| Same photo again (#C71C0E) | **Duplicate**   Likely duplicate of #C71C0B (0 m away) | **Duplicate check**   Likely duplicate of report #C71C0B (0 m away). Same photo as a report 0 m away, 0 h earlier |
| After a reviewer moves it to *Duplicate* | (same as above) | … 0 h earlier. Confirmed by a reviewer |
| Agent 3 gave no id or distance | `Likely duplicate of #NONE (None m away)` | Likely duplicate |

The web page keeps its wording ("Duplicate: No" with a grey caption), because there the caption is visibly a field name.

### Already verified locally

- `pytest`: **122 passed** (was 118).
- Both PDFs were rebuilt locally with the live values of #C71C0B and #C71C0E. The rows read exactly as in the "After" column.

## 3. What you do manually (about 25 min, mostly the Cloud Run build)

### Step 1 · Check it locally (3 min)

```powershell
cd C:\Users\aakas\ecoresolve-ai
ai-service\.venv\Scripts\python.exe -m pytest ai-service\tests\test_report.py -q
```
**Expected:** every test passes (15 in this file).

### Step 2 · Commit on a short branch and merge (5 min)

PR #7 (`fix/a7-e2e-issues`) is already merged on GitHub, but your **local** `main` is still at PR #6, so `git checkout main` refuses ("Your local changes … would be overwritten"). Create the branch straight from `origin/main`: it holds the same files as your current branch, so the uncommitted edits come along untouched.

```powershell
git fetch origin
git diff --stat HEAD origin/main     # must print nothing: same files, safe to switch
git checkout -b fix/pdf-duplicate-label origin/main
git status -s                         # your 4 modified files + the new .md are still listed

git add ai-service/app/agents/report.py ai-service/tests/test_report.py
git commit -m "fix: PDF duplicate row labelled 'Duplicate check' with agent 3's reason"

git add docs/issues-log.md docs/progress/m5-check3-pdf-duplicate-fix.md docs/progress/phase-b-thu3-sun6-report.md
git commit -m "docs: issues log #13 and M5 check 3 PDF duplicate-label fix"

git push -u origin fix/pdf-duplicate-label
```

Before the second commit, fix row 3 of the M5 table in `phase-b-thu3-sun6-report.md`. The note "This is failing to be fixed" is not accurate, because check 3 passes. Replace that row with:

```
| 3 | Report the **same photo** again from the same spot | Duplicate: "Likely duplicate" (nearest about 0 m). Its PDF says "Duplicate check: Likely duplicate of report #…" (issues log #13) |
```

On GitHub, open the PR into `main`, read the diff once, and **merge**. Then run `git checkout main; git pull` (the tree is clean by then, so the checkout works and local `main` catches up with PRs #7 and #8).

`docs/reviews/` is still untracked. Commit it separately if you want the Review 3 slides in the repo.

### Step 3 · Redeploy the AI service to Cloud Run (about 15 min, mostly build time)

**Why this step is needed:** the PDF is drawn by agent 6, which runs on Cloud Run. Render does **not** redeploy it when you merge to `main`. Until you redeploy, the live PDF keeps the old wording.

```powershell
cd C:\Users\aakas\ecoresolve-ai
gcloud config get-value project          # should print your EcoResolve project
powershell -ExecutionPolicy Bypass -File ai-service\scripts\deploy_cloudrun.ps1
```
**Expected:** the build ends with a service URL; it is the same as before, so `AI_SERVICE_URL` on Render does **not** change. Then open `https://<api>.onrender.com/api/health/ai`. It should return `ok: true`; give it up to 2 min for the cold start.

Render: **nothing to do.** No server or client file changed. If Render redeploys on the merge anyway, that is harmless.

### Step 4 · Check on the live URL (5 min)

1. Open **#C71C0E** (the duplicate) and tap **⬇ PDF**. The file should be named `incident-C71C0E.pdf`.
   **Expected:** AI analysis → **Duplicate check:** "Likely duplicate of report #C71C0B (0 m away). Same photo as a report 0 m away, 0 h earlier".
2. Open **#C71C0B** (the original) and tap **⬇ PDF**.
   **Expected:** **Duplicate check:** "Not a duplicate - No earlier report within 100 m and 72 h".
3. Optional, as `reviewer1`: move #C71C0E to **Duplicate** (a note is required) and download its PDF again.
   **Expected:** *Summary → Status* says Duplicate, and the Duplicate check row ends with "Confirmed by a reviewer".
4. Tick M5 checks 3 and 4 in `phase-b-thu3-sun6-report.md`.

If the PDF still shows the old **Duplicate** label, the Cloud Run deploy has not gone live yet. Check the newest revision in Cloud Run → `ecoresolve-ai` → Revisions, and repeat step 3.

## 4. For the report and viva

- **Chapter 6 (testing):** this is a good test-case row. Test M5-3/4: expected "Likely duplicate" in the PDF for the second report. Observed: a confusing label, because the PDF of the first report was compared with the page of the second. Root cause: label wording. Fix: relabel and print agent 3's reason. Regression test: `test_duplicate_row_is_labelled_so_it_cannot_be_read_as_the_status`.
- **Viva line:** "The web page and the PDF read the same stored field, `ai.duplicate`, so they can't disagree. What we fixed was presentation: a field label that shared its name with a status."
- **Learning log:** one line on why the business logic sits in a pure helper (`duplicate_text`): it can be unit-tested without parsing a PDF.
