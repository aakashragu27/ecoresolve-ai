# Phase B: step-by-step guide to close Mon 30 – Wed 2

These are the five open items from the Wed 2 Dec status (`phase-b-status-2026-12-02.md`, Section 3). Do them in order, because each one builds on the one before. Total time: about **1 h 45 min**. Do them first thing on Thu 3 Dec, before the Thu 3 plan tasks start.

| # | Item | Time | Done when |
|---|---|---|---|
| 1 | Review the agent code, rewrite learning-log lines 18–21 | 30 min | You can answer every question in 1.3 without looking |
| 2 | Commit your own `server/` changes separately | 5 min | `git log` shows a `fix:` commit with only server files |
| 3 | Commit today's work, push, open and merge the PR | 15 min | PR merged on GitHub, local `main` up to date |
| 4 | Test the Vision agent on 20 of your own photos | 35 min | Summary printed, CSV saved and committed |
| 5 | Re-check prompts and threshold, then update the hours log | 20 min | Decision written in issues log #6, hours logged |

**Before you start:**
- Open **PowerShell** in VS Code (Terminal → New Terminal, then pick *PowerShell* from the drop-down).
- Run every command from the repo root, `C:\Users\aakas\ecoresolve-ai`, unless a step says otherwise.
- Check that you're on the right branch. This should print `feat/phase-b-agents`:
  ```powershell
  git branch --show-current
  ```

---

## Item 1: Review the code and rewrite the learning log (30 min)

**Why:** Definition of Done #3 says *"You can explain every file it touched without the AI assistant."* Anything you can't explain is a viva risk.

### 1.1 Run the tests once, so you know the starting point is green

```powershell
ai-service\.venv\Scripts\python.exe -m pytest -q ai-service
```

(Run from the repo root; `pytest.ini` inside `ai-service` sets the paths, so no `cd` is needed.)

Expected: `57 passed`. If you see `ModuleNotFoundError`, the venv is missing a package. Run `.venv\Scripts\python.exe -m pip install -r requirements.txt` from `ai-service`, then try again.

> **Why `.venv\Scripts\python.exe` instead of `activate`?** PowerShell may refuse to run `Activate.ps1` (execution policy), and Smart App Control blocks `pytest.exe` (issues log #2). Calling the venv's `python.exe` directly avoids both.

### 1.2 Read the four files in this order

Open each file in VS Code and read it top to bottom, comments included.

| Order | File | What to focus on |
|---|---|---|
| 1 | `ai-service/app/config.py` | Every number and list. Notice that agents never hard-code a number; they read it from here |
| 2 | `ai-service/app/agents/intake.py` | `MASK_RULES` (the order matters), `normalise()`, `validate()`, `run()` |
| 3 | `ai-service/app/agents/vision.py` | `softmax()`, `decide()`, `ClipClassifier._build_class_vectors()`, `run()` and `fallback()` |
| 4 | `ai-service/app/main.py` | `lifespan()` (model loads once), the `try/except` around vision, `runLog` |

Then skim the tests. Each test name is a sentence that states a rule:
- `ai-service/tests/test_intake.py`
- `ai-service/tests/test_vision.py`
- `ai-service/tests/test_main.py`

### 1.3 Self-check: answer these out loud without looking

If you can't answer one, re-read the file it points to. Short model answers are folded underneath each question.

1. **Why does the phone rule run before the Aadhaar rule, and the "9+ digits" rule run last?**
   <details><summary>Answer</summary>Each rule runs on the text left by the rule before it. Specific patterns go first so they claim their match with the correct token. The generic "any 9+ digits" rule would otherwise swallow phone numbers and Aadhaar numbers as plain `[ID]`.</details>
2. **Why is a 6-digit pincode not masked?**
   <details><summary>Answer</summary>No rule matches 6 digits: phone needs 10, Aadhaar 12, the generic rule 9+. A pincode is location, not personal identity, and reviewers need it.</details>
3. **What does "zero-shot" mean?**
   <details><summary>Answer</summary>The model was never trained on our categories. We describe each category in words (prompts), and CLIP compares the photo with those sentences. No labelled training data is needed.</details>
4. **Why are several prompts averaged per category?**
   <details><summary>Answer</summary>One sentence can be phrased badly for some photos. Averaging the vectors of 4 phrasings gives a steadier "meaning" of the category (prompt ensembling).</details>
5. **What is softmax for?**
   <details><summary>Answer</summary>It turns the 7 similarity numbers into scores between 0 and 1 that add up to 1. The top score is the confidence.</details>
6. **What is the "uncertain" catch-all class?**
   <details><summary>Answer</summary>Prompts for photos with no issue (a selfie, a clean street, a screenshot). If it wins, the photo is not a real report, so it goes to a reviewer.</details>
7. **When is `needsReview` true?**
   <details><summary>Answer</summary>When the top score is below 0.45, or when the catch-all class wins. Exactly 0.45 is accepted.</details>
8. **Why is `VISION_LOGIT_SCALE` 50 and not CLIP's own 100?**
   <details><summary>Answer</summary>At 100 the scores were over-confident: wrong answers still scored 0.70–0.90, so the 0.45 threshold never caught them. At 50 the scores spread out, and the threshold sends shaky results to review (issues log #6).</details>
9. **What happens if the photo URL is broken or CLIP isn't loaded?**
   <details><summary>Answer</summary>Vision raises `VisionError`. `main.py` catches it, returns `fallback()` (uncertain + needsReview + error), logs `ok: false` in `runLog`, and `/analyze` still returns 200. The report is never lost (FR-19).</details>
10. **Why don't the tests download CLIP?**
    <details><summary>Answer</summary>`conftest.py` sets `LOAD_MODELS=0`, and the decision logic is tested with fake scores. Tests stay fast (under 1 s) and work offline.</details>
11. **What is the 512-number `embeddings.image` for?**
    <details><summary>Answer</summary>The Duplicate agent (Thu 3) compares it with nearby incidents' vectors. Very similar vectors suggest the same scene, so a likely duplicate.</details>

### 1.4 Rewrite learning-log lines 18–21 in your own words

1. Open `docs/learning-log.md` and scroll to **Phase B**.
2. For each of lines 18–21, read the draft, close it, and write **one sentence of your own** that explains the idea, as if answering a viva question. Keep the bold title at the start.
3. Keep at least one concrete detail per line: a number (0.45, 512, 50) or a file name. Concrete lines are easier to recall in the viva.
4. Save the file. It is committed in item 3.

---

## Item 2: Commit your own `server/` changes separately (5 min)

**Why:** these changes (clearer Render start-up checks, Node 24 pin) were made before today and have nothing to do with the agents. A separate commit keeps the history honest and easy to explain.

### 2.1 Look at what changed

```powershell
git diff server/package.json server/src/index.js
```

You should see two changes: `"node": "24.x"` in `package.json`, and extra checks in `index.js` (`MONGODB_URI` format, `<password>` placeholder, hints for Atlas errors, listening on `0.0.0.0`). If you see anything you don't recognise, stop and check before committing.

### 2.2 Make sure the server tests still pass

```powershell
npm test --prefix server
```

(`--prefix server` runs the tests in `server/` without changing folder, so the `git add` paths below still work. Your prompt must keep showing `...\ecoresolve-ai>` and **not** `...\ecoresolve-ai\server>`.)

### 2.3 Commit only the server files

```powershell
git add server/package.json server/src/index.js server/.node-version client/.node-version
git commit -m "fix: clearer Render start-up checks and pin Node 24"
```

### 2.4 Check that the commit holds only those 4 files

```powershell
git show --stat HEAD
```

> Warnings like `LF will be replaced by CRLF` are harmless. Git is only normalising line endings on Windows.

---

## Item 3: Commit today's work, push, open and merge the PR (15 min)

**Why:** the working rules say *main is always deployable* and *no branch open more than 2 days*. One commit per plan day makes the history evidence of daily progress for the reviews.

### 3.1 Commit 1: Mon 30, Intake agent

```powershell
git add ai-service/app/agents/__init__.py ai-service/app/agents/intake.py ai-service/tests/test_intake.py ai-service/tests/conftest.py ai-service/app/agents/.gitkeep ai-service/tests/.gitkeep
git commit -m "feat: Intake agent with masking rules and pytest cases"
```

(The two `.gitkeep` files are included because the folders now hold real files, so the placeholders were deleted.)

### 3.2 Commit 2: Tue 1, Vision agent

```powershell
git add ai-service/app/agents/vision.py ai-service/tests/test_vision.py ai-service/requirements.txt ai-service/.env.example ai-service/scripts .gitignore ai-service/eval_images/README.md
git commit -m "feat: Vision agent with CLIP zero-shot and evaluation script"
```

### 3.3 Commit 3: Wed 2, wiring and tuning

```powershell
git add ai-service/app/config.py ai-service/app/main.py ai-service/tests/test_main.py
git commit -m "feat: wire Intake and Vision into /analyze, tune prompts and threshold"
```

### 3.4 Commit 4: docs

```powershell
git add README.md docs
git commit -m "docs: Phase B progress, learning log and issues log"
```

### 3.5 Check that nothing was left behind

```powershell
git status
git log --oneline -6
```

- `git status` should say `nothing to commit, working tree clean`.
- If `ai-service/.env` appears, **do not add it**. It holds your `HF_TOKEN` and is git-ignored on purpose.
- `git log` should show your 5 new commits (1 fix, 3 feat, 1 docs) above `Merge pull request #4`.

### 3.6 Push the branch

```powershell
git push -u origin feat/phase-b-agents
```

### 3.7 Open the PR on the GitHub website

The GitHub CLI (`gh`) isn't installed, so use the browser.

1. Go to `https://github.com/aakashragu27/ecoresolve-ai`. A yellow bar should say *"feat/phase-b-agents had recent pushes"*. Click **Compare & pull request**.
2. Check: **base:** `main` ← **compare:** `feat/phase-b-agents`.
3. **Title:** `feat: Phase B - Intake and Vision agents (Mon 30 – Wed 2)`
4. **Description** (paste and adjust):
   ```
   Plan days Mon 30 Nov – Wed 2 Dec.

   - Intake agent: validation + masking of emails, phones, Aadhaar/PAN/voter ID (FR-10, NFR-04)
   - Vision agent: CLIP ViT-B/32 zero-shot, 6 categories + catch-all, 0.45 threshold → Needs review (FR-11)
   - /analyze runs agents 1–2 for real; 3–5 still stubbed; runLog has real timings (FR-18)
   - Vision failure never fails /analyze (FR-19)
   - scripts/evaluate_vision.py for photo evaluation and threshold sweep
   - Pinned torch 2.9.1 / transformers 4.57.6 (Smart App Control, issues log #5)
   - Separate fix: clearer Render start-up checks, Node 24

   Tests: 57 passed (pytest), server npm test passing.
   ```
5. Click **Create pull request**, read the **Files changed** tab once, then **Merge pull request → Confirm merge**.
6. Click **Delete branch** on GitHub.

### 3.8 Bring your laptop's `main` up to date

```powershell
git checkout main
git pull
git branch -d feat/phase-b-agents
```

> **Render:** pushing to `main` redeploys the API and the client automatically. Nothing in this PR changes their behaviour except the stricter start-up checks. Open the Render dashboard and confirm both show **Live**. The AI service isn't on Render (that's Fri 4), so there's nothing else to deploy.

---

## Item 4: Test the Vision agent on 20 of your own photos (35 min)

**Why:** this is the Tue 1 plan task. So far the agent has only been checked on 28 public photos with noisy labels. Your own photos are what reviewers and the report care about.

### 4.1 Start a branch for this work

```powershell
git checkout -b chore/vision-own-photos
```

### 4.2 Collect the photos (about 15 min)

You need **20 photos** in this mix:

| Folder | How many | Examples |
|---|---|---|
| `plastic_waste` | 2–3 | Bottles or bags on a roadside, plastic in a canal |
| `mixed_waste` | 2–3 | Overflowing bin, garbage heap with mixed rubbish |
| `water_leak` | 2–3 | Leaking pipe or tap, clean water running on a road |
| `smoke` | 2–3 | Burning garbage, smoky chimney. **If smoke is the main thing visible, it's `smoke`**, even from a waste pile |
| `sewage` | 2–3 | Overflowing drain, black sewage water, open manhole |
| `fallen_tree` | 2–3 | Fallen tree or big branch on a road or wall |
| `uncertain` | 2–3 | Photos with **no issue**: a clean street, a selfie, a screenshot, your room |

**Tips:**
- **Own photos are best**, taken with your phone around your area. They look exactly like real citizen reports. If you can't find a category nearby, older photos from your gallery are fine.
- **Vary them:** near and far, day and evening, landscape and portrait. Don't take 3 near-identical shots of one scene, because that inflates the result.
- **Label honestly.** Ask yourself "what would a reviewer pick?" before the script tells you what CLIP thinks.
- **File type must be JPG, PNG or WEBP.** iPhones save **HEIC** by default, and the script skips those. Either set *Settings → Camera → Formats → Most Compatible* before shooting, or share the photo to your laptop through WhatsApp or Google Photos "download", which converts to JPG.
- **Privacy:** the photos stay on your laptop. The folder is git-ignored, so faces or number plates never reach GitHub.

### 4.3 Put them in the folders

1. Open `C:\Users\aakas\ecoresolve-ai\ai-service\eval_images` in File Explorer.
2. Create the 7 sub-folders with **exactly** these names (lowercase, underscores):
   ```
   plastic_waste   mixed_waste   water_leak   smoke   sewage   fallen_tree   uncertain
   ```
   Or create them in one go:
   ```powershell
   "plastic_waste","mixed_waste","water_leak","smoke","sewage","fallen_tree","uncertain" | ForEach-Object { New-Item -ItemType Directory -Force "ai-service\eval_images\$_" }
   ```
3. Copy each photo into its folder. File names don't matter.
4. Check the count:
   ```powershell
   Get-ChildItem ai-service\eval_images -Directory | ForEach-Object { "{0,-15} {1}" -f $_.Name, (Get-ChildItem $_.FullName -File).Count }
   ```

### 4.4 Run the evaluation

```powershell
cd ai-service
.venv\Scripts\python.exe scripts\evaluate_vision.py --sweep
```

- The first lines load CLIP (about 8 s; longer the first time after a reboot).
- Ignore warnings about **symlinks** or a **slow image processor**. They are harmless.

### 4.5 Read the output

**Per-photo lines.** The first column tells you what happened:

| Mark | Meaning | Good or bad |
|---|---|---|
| `ok ` | Final category = your label | ✅ |
| `rev` | Sent to Needs review (a reviewer will decide) | ⚠️ Safe. Look at `best guess`: if it's right, the system was just careful |
| `XX ` | Wrong **and** auto-accepted | ❌ The cases to study in item 5 |

**Summary block:**

| Line | What it tells you | Rough target |
|---|---|---|
| Accuracy (final category) | Share of photos where the final answer equals your label | 70%+ is good for zero-shot |
| Best-guess accuracy (prompts) | How good the prompts are, ignoring the threshold | Higher than Accuracy |
| Sent to Needs review | Reviewer workload | 15–30% |
| Wrong but auto-accepted | Mistakes nobody would check | **As low as possible**, under 20% |
| Average time per photo | Speed on CPU | Under 1 s (NFR-02 allows 20 s) |

Below that come the **confusion matrix** (rows = your label, columns = prediction; the diagonal is correct), **precision and recall per class**, and the **threshold sweep**.

### 4.6 Save the results for chapter 6

1. The script prints `Saved eval_results\vision-YYYYMMDD-HHMM.csv`. That file has only file names and scores, so it's safe to commit.
2. Create `docs/report/vision-evaluation-notes.md`, and paste the **summary block, confusion matrix and sweep** under a heading such as `## Run 1: 20 own photos, 3 Dec 2026, threshold 0.45, scale 50`.
3. Commit:
   ```powershell
   cd ..
   git add ai-service/eval_results docs/report/vision-evaluation-notes.md
   git commit -m "test: Vision agent evaluated on 20 own photos"
   ```

---

## Item 5: Re-check prompts and threshold, then update the hours log (20 min)

**Why:** this is the Wed 2 plan task. The 0.45 threshold and scale 50 were chosen on public photos; confirm or adjust them on yours.

### 5.1 Study each `XX` line (wrong and auto-accepted)

For each one, open the photo and decide which case it is:

| Case | Example | What to do |
|---|---|---|
| **A. Your label is debatable** | A burning heap labelled `mixed_waste` but mostly smoke | Fix the **label** (move the photo) per the labelling rule. Don't touch the prompts |
| **B. A prompt is missing or misleading** | A wet road after rain predicted as `water_leak` | Edit prompts (5.2) |
| **C. The photo is genuinely hard** | Dark, blurry, tiny subject | Leave it. Needs review exists for this |

### 5.2 If you found case B: edit the prompts (one change at a time)

1. Open `ai-service/app/config.py`.
2. Make **one** change, either to a category in `CATEGORY_PROMPTS` or to the catch-all list `UNCERTAIN_PROMPTS`:
   - **Add a prompt** to the category that *should* have won, describing what makes it different. Example: add `"a photo of water gushing from a broken pipe"` to `water_leak`.
   - **Or add a catch-all prompt** for a normal scene that keeps being mistaken for an issue. Example: add `"a photo of a wet road after rain"` to `UNCERTAIN_PROMPTS`.
3. **Rules for good prompts:**
   - Start with `"a photo of ..."`.
   - Describe the **category in general**, never one specific photo (no "a red bottle next to a blue gate"). Otherwise you are fitting the test photos, and the Thu 10 evaluation will expose it.
   - Keep 3–6 prompts per category.
4. Re-run the script, and compare **Accuracy** and **Wrong but auto-accepted** with Run 1:
   ```powershell
   cd ai-service
   .venv\Scripts\python.exe scripts\evaluate_vision.py --sweep
   ```
   - **Better** (accuracy up, or wrong auto-accepted down, without the other getting worse): keep the change.
   - **Same or worse:** undo it with `git checkout -- app/config.py`.
5. Stop after 2–3 attempts. Diminishing returns, and Thu 3 has a full day planned.

### 5.3 Decide the threshold from the sweep

Look at the sweep table at the bottom of your **last** run:

- **Keep 0.45** (the FR-11 value) if its row is as good as its neighbours. This is the most likely outcome.
- **Change it only if** another row is clearly better on your photos, for example 0.40 with the same accuracy and fewer reviews, or 0.50 with fewer wrong auto-accepts and the same accuracy. Then set `CONFIDENCE_THRESHOLD` in `config.py`. If you change it, also update the 0.45 value in `docs/learning-log.md`. The Requirements doc says 0.45, so the report must explain the change.
- **Don't change** `VISION_LOGIT_SCALE` unless the sweep shows every threshold giving the same result again. That pattern means over-confidence (issues log #6).

### 5.4 Record the decision in issues log #6

Open `docs/issues-log.md`, go to **## 6**, and add a line at the end:

```
- **Update 3 Dec (own photos, 20):** accuracy __/20, Needs review __, wrong auto-accepted __.
  Prompt changes: <none | what you changed>. Threshold kept at 0.45 / changed to __ because <reason>.
```

### 5.5 Run the tests and commit

```powershell
.venv\Scripts\python.exe -m pytest -q
cd ..
git add ai-service/app/config.py ai-service/eval_results docs
git commit -m "chore: tune vision prompts and threshold on own photos"
git push -u origin chore/vision-own-photos
```

Tests must show `57 passed`. If a test fails after a prompt change, it is almost certainly `test_every_category_has_at_least_three_prompts`: keep at least 3 per list.

Then open and merge the PR as in 3.7 (title `chore: tune Vision agent on own photos`), and update your laptop:

```powershell
git checkout main
git pull
git branch -d chore/vision-own-photos
```

### 5.6 Update the hours log

The plan uses an hours log for the reviews and the report's appendix. If you don't have one yet, create `docs/hours-log.md`:

```markdown
# Hours log

| Date | Plan task | Planned h | Actual h | Notes |
|---|---|---|---|---|
| Mon 30 Nov | Intake agent + pytest | 1 | 1 | 36 masking/validation tests |
| Tue 1 Dec | Vision agent, CLIP zero-shot, own photos | 1 | 1 | Photos tested on 3 Dec |
| Wed 2 Dec | Tune prompts and 0.45 threshold | 1 | 1 | Logit scale 50; issues #5, #6 |
| Thu 3 Dec | Close Mon 30 – Wed 2 items (review, commits, own photos) | – | 1.75 | Taken from the Thu 3 leave day |
```

Fill **Actual h** with the time you really spent. Commit it with your next Thu 3 commit (`docs: hours log`).

---

## Final checklist

- [ ] `pytest` shows 57 passed, `npm test` passes in `server/`
- [ ] Learning-log lines 18–21 rewritten in your own words
- [ ] `fix:` commit with only the 4 server/client files
- [ ] PR for `feat/phase-b-agents` merged; branch deleted; local `main` pulled
- [ ] Render dashboard shows API and client **Live**
- [ ] 20 own photos in `ai-service/eval_images/<category>/` (not in git)
- [ ] `docs/report/vision-evaluation-notes.md` with Run 1 results; CSV committed
- [ ] Prompt and threshold decision recorded in issues log #6; second PR merged
- [ ] Hours log updated

When every box is ticked, Mon 30 – Wed 2 meet the Definition of Done, and you can start **Thu 3** (reviewer dashboard, seed script, Duplicate and Priority agents, pipeline wiring).
