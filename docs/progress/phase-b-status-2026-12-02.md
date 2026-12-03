# EcoResolve AI: Phase B status, Wed 2 Dec 2026

**Scope of this file:** Phase B tasks Mon 30 Nov – Wed 2 Dec from the *Revised Project Plan (25 Nov – 20 Dec)*, checked against the *Requirements & Development Strategy* doc and the code on `main` (Phase A, PR #4).

**Status:** the code for Mon 30, Tue 1 and Wed 2 is written and tested on branch `feat/phase-b-agents` but **not committed yet**. Three things are still needed before these days count as done under the plan's Definition of Done: you review and commit the code, you test it on your own 20 photos, and you update the hours log. See [Section 3](#3-manual-steps-to-close-mon-30--wed-2).

| Plan day | Task | Code | Your manual part |
|---|---|---|---|
| Mon 30 Nov (1 h) | Intake agent + pytest for the masking rules | ✅ Done, 36 tests | Review, explain, commit |
| Tue 1 Dec (1 h) | Vision agent with CLIP zero-shot, tested on 20 of your own photos | ✅ Agent done; checked on 28 public photos | **Take and label your 20 photos, run the script** |
| Wed 2 Dec (1 h) | Tune category prompts and the 0.45 threshold; low confidence → "Needs review" | ✅ Routing done, first tuning done | Re-check the tuning on your photos |

---

## 1. Where the project stood this morning

| Area | State on `main` |
|---|---|
| Phase A (25–29 Nov) | Merged (PR #4): models, auth, incident APIs, citizen pages, Postman collection, chapter 1 draft |
| AI service | Fixed-JSON `/analyze` stub. `app/agents/` was empty |
| Node → AI call | `server/src/services/aiClient.js` exists but is **not called** on submit yet (that is Thu 3) |
| Uncommitted, not mine | `server/package.json` (Node `24.x`), `server/src/index.js` (clearer Render start-up checks), `client/.node-version`, `server/.node-version`. **I left these unchanged.** Commit them separately (step 3.2) |

---

## 2. What was implemented today

### 2.1 Mon 30: Intake agent (FR-10, NFR-04)

**File:** `ai-service/app/agents/intake.py`, plain Python with no model (under 1 ms per report).

- **Normalises** the description: removes control characters and collapses runs of spaces and newlines.
- **Validates:** length 20–1000 after trimming; `imageUrl` must be http(s); at least 10 letters must remain once personal data is removed, so "call 98765 43210" alone is rejected.
- **Masks**, in this order (most specific first):

| Kind | Examples | Token |
|---|---|---|
| Email | `ravi.k@gmail.com` | `[EMAIL]` |
| Indian mobile | `9876543210`, `98765 43210`, `+91-98765-43210`, `09876543210`, `987-654-3210` | `[PHONE]` |
| Landline with STD code | `044-24356789`, `080 2345 6789` | `[PHONE]` |
| Aadhaar | `2345 6789 0123`, `234567890123` | `[ID]` |
| PAN / Voter ID | `ABCDE1234F`, `XYZ1234567` | `[ID]` |
| Any other 9+ digit run | `123456789012345` | `[ID]` |

- **Not masked** (tested): pincodes, dates, times, ward and door numbers, years, "bus stop 21B".
- **Output:** the contract's `{ valid, maskedDescription, maskedCount }`, plus `maskedTypes` (count per kind) and `errors` (reasons when invalid).

**Tests:** `ai-service/tests/test_intake.py` has 36 cases (every format above, the "must not mask" list, the contract example, invalid inputs).

### 2.2 Tue 1: Vision agent with CLIP zero-shot (FR-11, NFR-06)

**File:** `ai-service/app/agents/vision.py`

- **Model:** `openai/clip-vit-base-patch32` through Hugging Face `transformers`, CPU only. Loaded **once at start-up** (8 s on your laptop; the first run downloads about 600 MB). `GET /health` now reports `modelsLoaded: true` and which agents are live.
- **How it scores:**
  1. 6 categories × 4 prompts each, plus 7 catch-all prompts for "no issue in this photo". The vectors of each set's prompts are averaged (prompt ensembling).
  2. Photo → 512-number vector, then cosine similarity to the 7 class vectors, then softmax.
- **Decision:** the top class and its score. `bestGuess` (the best real category) is always returned, so a reviewer sees it even when the result is uncertain.
- **Speed:** about 80–130 ms per photo on CPU after loading; about 0.9 s including the Cloudinary download. This is well inside NFR-02 (20 s).
- **Cloudinary:** the photo is fetched as a 640 px copy (`c_limit,w_640` is inserted into the URL), which is faster with the same result.
- **Embedding:** the 512-number image vector is returned in `embeddings.image`, ready for the Duplicate agent on Thu 3.
- **Never blocks a report (FR-19):** if the photo can't be downloaded or CLIP isn't loaded, vision returns `uncertain` + `needsReview: true` + `error`, and `/analyze` still answers 200. The failure is logged in `runLog` with `ok: false`. This was tested live with a blocked URL.

**`/analyze` now runs:** Intake (live), then Vision (live), then Duplicate, Priority and Recommendation as **stubs**. The response shape is unchanged, so the Node API needs no change. `runLog` has one entry per agent with real `ms`, `ok`, `outputSummary` and `error` (the FR-18 fields).

**Evaluation script:** `ai-service/scripts/evaluate_vision.py` reads `eval_images/<category>/*.jpg` and prints:
- one line per photo
- accuracy, and best-guess accuracy (how good the prompts are)
- Needs-review rate and wrong-but-auto-accepted rate
- confusion matrix, and precision and recall per class
- with `--sweep`, a threshold sweep from 0.30 to 0.60

It also saves a CSV to `eval_results/`. The same script serves **Thu 10 Dec** (100-photo evaluation for chapter 6).

**Tests:** `ai-service/tests/test_vision.py` has 14 cases (softmax, threshold edge at exactly 0.45, catch-all routing, URL resize, missing-model error, fallback). They use fake scores, so **pytest never downloads CLIP**.

### 2.3 Wed 2: tune prompts and the threshold; route low confidence to Needs review

- **Routing rule:** if the top score is below 0.45 **or** the catch-all class wins, then `category = "uncertain"` and `needsReview = true`. Exactly 0.45 is accepted.
- **Everything tunable is in `app/config.py`**: `CATEGORY_PROMPTS`, `UNCERTAIN_PROMPTS`, `CONFIDENCE_THRESHOLD = 0.45` and the new `VISION_LOGIT_SCALE = 50`. This follows the plan's "config, not code" rule.
- **First tuning run:** 28 public Wikimedia Commons photos, 4 per category. These were **not** your photos, and the labels are noisy.

| Setting | Accuracy | Needs review | Wrong but auto-accepted |
|---|---|---|---|
| CLIP default scale 100, threshold 0.45 | 20/28 (71%) | 3 | 7 of 25 (28%) |
| Prompt wording changes only | 20/28 | 3 | 7 |
| Catch-all prompts scored separately | 19/28 | — | 7 |
| **Scale 50, threshold 0.45 (kept)** | **20/28 (71%)** | **7** | **4 of 21 (19%)** |

- **Finding (issues log #6):** at CLIP's own scale, wrong answers still scored 0.70–0.90, so **no threshold from 0.30 to 0.55 changed anything**. With scale 50, 0.45 is the balance point. Lower thresholds let more wrong answers through; higher thresholds cost accuracy (0.50 gives 61%).
- **Per class on the check set:** plastic waste and fallen tree were strong (recall 1.00). Sewage and smoke were the weakest. Smoke and mixed waste overlap whenever waste is being burned.
- **Labelling rule to use from now on:** if visible smoke is the main problem, label it `smoke`, even when the smoke comes from a waste pile. Use the same rule when you label your own photos and when reviewers correct categories.

### 2.4 Other changes

| File | Change |
|---|---|
| `ai-service/requirements.txt` | Exact versions pinned. CPU-only torch index. `torch==2.9.1+cpu`, `transformers==4.57.6` (see issues log #5) |
| `ai-service/.env.example` | `HF_TOKEN`, `LOAD_MODELS` (set `0` to start without CLIP) |
| `ai-service/app/config.py` | Reads `ai-service/.env` with python-dotenv |
| `ai-service/tests/conftest.py` | Forces `LOAD_MODELS=0` in tests |
| `ai-service/eval_images/README.md` + `.gitignore` | Your photos stay **local and out of git** (privacy); only the README is committed |
| `README.md` | AI-service setup, `LOAD_MODELS`, how to run the evaluation |
| `docs/learning-log.md` | Lines 18–21 (Intake, CLIP, threshold, failure handling) as drafts |
| `docs/issues-log.md` | #4 fixed; new #5 (App Control blocks torch DLLs), #6 (CLIP over-confidence) |

**Test result:** `python -m pytest -q` gives **57 passed, 0 warnings** in 0.4 s.

---

## 3. Manual steps to close Mon 30 – Wed 2

Do these in order. Run commands from `C:\Users\aakas\ecoresolve-ai` in PowerShell.

### 3.1 Review the code (Definition of Done #3, about 20 min)

Read these four files top to bottom. You must be able to explain each one without help in the viva:
- `ai-service/app/agents/intake.py`: why the order of `MASK_RULES` matters
- `ai-service/app/agents/vision.py`: prompt averaging, softmax, `decide()`
- `ai-service/app/config.py`: every number and why it is there
- `ai-service/app/main.py`: why a vision error still returns 200

Then rewrite learning-log lines 18–21 in your own words.

### 3.2 Commit your own server changes separately

The Render start-up checks in `server/` were yours and are unrelated to today's agents. Commit them on their own:

```powershell
git add server/package.json server/src/index.js server/.node-version client/.node-version
git commit -m "fix: clearer Render start-up checks and pin Node 24"
```

### 3.3 Commit today's work, one commit per plan day

```powershell
git add ai-service/app/agents/__init__.py ai-service/app/agents/intake.py ai-service/tests/test_intake.py ai-service/tests/conftest.py
git commit -m "feat: Intake agent with masking rules and pytest cases"

git add ai-service/app/agents/vision.py ai-service/tests/test_vision.py ai-service/requirements.txt ai-service/.env.example ai-service/scripts .gitignore ai-service/eval_images/README.md
git commit -m "feat: Vision agent with CLIP zero-shot and evaluation script"

git add ai-service/app/config.py ai-service/app/main.py ai-service/tests/test_main.py
git commit -m "feat: wire Intake and Vision into /analyze, tune prompts and threshold"

git add -A README.md docs ai-service/app/agents/.gitkeep ai-service/tests/.gitkeep
git commit -m "docs: Phase B progress, learning log and issues log"

git push -u origin feat/phase-b-agents
```

Then open a PR on GitHub and merge it today. The working rule is "no branch open more than 2 days".

> Merging needs **no Render redeploy**. The AI service isn't hosted yet (that is Fri 4), and the Node API doesn't call `/analyze` until Thu 3.

### 3.4 Tue 1 task: test on 20 of your own photos (about 30 min)

1. Take or collect **20 photos**: at least 2 per category, plus 2–3 photos with no issue (a selfie, a clean road, a screenshot). Phone photos from your own area are best, because they look like real reports.
2. Put them in folders named exactly:
   ```
   ai-service\eval_images\plastic_waste\   mixed_waste\   water_leak\   smoke\
                          sewage\          fallen_tree\   uncertain\
   ```
3. Run:
   ```powershell
   cd ai-service
   .venv\Scripts\activate
   python scripts\evaluate_vision.py --sweep
   ```
4. Copy the summary into `docs/report/` notes for chapter 6. The CSV in `ai-service/eval_results/` is safe to commit: it holds only file names and scores, no photos.

### 3.5 Wed 2 task: re-check the tuning on your photos (about 20 min)

1. Read the `XX` lines in the output (wrong and auto-accepted). For each one, decide whether the prompt is the problem or the label is ambiguous.
2. If a prompt is the problem, edit only `CATEGORY_PROMPTS` / `UNCERTAIN_PROMPTS` in `app/config.py`. Use general wording that describes the category, not wording that describes one specific photo.
3. Re-run the script. Keep a change only if accuracy goes up or "wrong auto-accepted" goes down.
4. Look at the sweep. If a different threshold clearly wins on **your** photos, change `CONFIDENCE_THRESHOLD`. Otherwise keep 0.45, which is the FR-11 value. Write the decision and the numbers in issues log #6.
5. `python -m pytest -q` must still pass. Then commit as `chore: tune vision prompts on own photos`.

### 3.6 Housekeeping

- **Hours log:** 3 h (Mon 30, Tue 1, Wed 2).
- **Optional:** add `HF_TOKEN` to `ai-service\.env` (`copy .env.example .env`). This gives faster, rate-limit-free model downloads.
- **Optional:** the `huggingface_hub` symlink warning on Windows is harmless. To silence it, turn on Developer Mode (Settings → System → For developers). Leave Smart App Control **on**.

---

## 4. Tasks still to do (Thu 3 Dec – Sun 20 Dec)

### Phase B, remainder: Reviewer flow, all 7 agents, code freeze

| Day | Task (from the plan) | Ready / notes from today |
|---|---|---|
| **Thu 3 · leave (8 h)** | Reviewer dashboard: all incidents, filters, status changes (409 on bad moves, note required for Rejected/Duplicate) + seed script with 10 incidents (3 h) | Routes `/admin` and `/admin/incidents/:id` exist as pages. Needs `GET /api/incidents`, `PATCH /:id/status` |
| | Duplicate agent: distance, time window, embedding similarity, embeddings stored with the incident (1.5 h) | Image embedding is **already returned** by Vision. Still needs MiniLM (`sentence-transformers`). **Check it loads under Smart App Control first** (pin as in #5). Thresholds are already in `config.py` |
| | Priority agent with per-factor breakdown (1 h) | Band limits are in `config.py`. Add factor weights and category severity scores there too |
| | Pipeline: one state object through agents 1–4, each step logged to AgentRun; API calls `/analyze` on submit; results on the incident page (2.5 h) | Move the sequence from `main.py` into `app/pipeline.py`. In Node: after `res.status(201)`, call `aiClient.analyze()` with `nearby` (100 m / 72 h geo query) and `reportsNearbyLast30d` (200 m / 30 d). Save `description = intake.maskedDescription`, the `ai.*` fields, `ai.embeddings`, an `AgentRun` from `runLog`, and `ai.status = done/failed`. **Decide whether to add `ai.bestGuess`** to the Incident schema; Mongoose drops unknown fields otherwise. Add `POST /:id/analyze` for re-runs (FR-19) |
| **Fri 4 · leave (8 h)** | Choose AI hosting and deploy the AI service (1.5 h) | **Render free (512 MB RAM) is too small for torch + CLIP** (about 1 GB). Recommended: a Hugging Face Space (Docker, free CPU Basic). Write the `Dockerfile` (`pip install -r requirements.txt`, `LOAD_MODELS=1`, port 7860). The ZeroGPU option is eligible from about 10 Dec (account age) but isn't needed for CPU inference. Check the current Space limits on the day |
| | 30–40 knowledge-base entries (1 h); ChromaDB ingest + Recommendation agent (1 h) | Schema in the Requirements doc (`key, category, title, precautions, department, actionSteps, source`) |
| | Report agent PDF + download button (1 h); analytics API (1 h); reviewer category correction (1 h); full redeploy + end-to-end check (1.5 h) | Set `AI_SERVICE_URL` on the Render API to the Space URL |
| **Sat 5 (4 h)** | Analytics dashboard (stat cards, Recharts trend, Leaflet hotspots); seed to 60–100 incidents; full redeploy | |
| **Sun 6 (4 h)** | **Review 4** (0.5 h); bug fixes (1 h); code freeze, tag `v1.0-freeze` (0.5 h); draft chapter 2 (1.5 h); assemble chapter 3 (0.5 h) | |

### Phase C · Mon 7 – Sun 13 Dec: testing and evaluation (Sat 12 off)

| Day | Task |
|---|---|
| Mon 7 | Playwright e2e: sign-in, submit report, reviewer status change, PDF download, dashboard loads |
| Tue 8 | Rest Assured suite (about 12 tests: auth, CRUD, 401/403, validation, 409) |
| Wed 9 | pytest for masking (**done today**), distance and the priority formula |
| Thu 10 | Vision on about 100 labelled photos (**script ready**: grow `eval_images/` to about 14 per category) + Duplicate agent on 20 built pairs |
| Fri 11 | Draft chapter 6 |
| Sun 13 | Chapter 4 diagrams (DFD 0/1, ER, use case, sequence), chapter 5 with code excerpts and screenshots, **Review 5**, hours log |

### Phase D · Mon 14 – Sun 20 Dec: report and submission

| Day | Task |
|---|---|
| Mon 14 | Apply Review 5 comments (fixes only) |
| Tue 15 | Chapter 7, conclusion and future scope |
| Wed 16 | Abstract, certificate, contents, list of figures, references |
| Thu 17 | User-manual appendix |
| Fri 18 | Re-run all test suites against the live URL; refresh screenshots |
| Sat 19 | Format to the MCA template, proofread; demo rehearsal + 3-min backup video; buffer |
| Sun 20 | **Review 6**, submit report + live URL + repo link, tag `v1.0-submission`, viva prep |

---

## 5. Risks and decisions to watch

1. **Smart App Control and new native packages.** Every new library with compiled code can be blocked: sentence-transformers' dependencies and ChromaDB (Thu 3 / Fri 4). Test each one in a throw-away venv first, then pin the version that loads.
2. **AI hosting memory.** CLIP + MiniLM + torch need about 1.2 GB RAM, so the AI service can't go on Render free. Decide on the Hugging Face Space on Fri 4 morning, before writing the Dockerfile.
3. **Cold start.** A sleeping Space takes about 30–60 s plus model loading. The Node 60 s timeout and FR-19 (save first, analyse in the background, "Re-run AI") already cover this. Open the Space before each review demo to wake it.
4. **Vision accuracy.** 71% on the public set. Expect real numbers only after step 3.4. Needs review is the safety net, and chapter 6 should report both accuracy and the review rate.
5. **Tag dates.** The Requirements doc says `v1.0` on 15 Dec; the revised plan says `v1.0-submission` on 20 Dec. **The plan wins.**
