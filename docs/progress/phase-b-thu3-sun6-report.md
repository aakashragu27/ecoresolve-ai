# EcoResolve AI: Phase B Thu 3 – Sun 6 Dec, implementation report

**Prepared:** Mon 7 Dec 2026 · **Branch:** `feat/phase-b-thu-sun` (from `main` at `4ad779b`) · **State:** code written and tested, **not committed yet**

This file covers the Phase B tasks dated **Thu 3, Fri 4, Sat 5 and Sun 6 Dec** in the *Revised Project Plan (25 Nov – 20 Dec 2026)*, checked against the *Requirements & Development Strategy* (10 Nov). Part 1 says what was built and how it was checked. Part 2 lists the manual steps, in order, that you must do before these days count as done under the Definition of Done. Those steps are: review, commit, deploy, seed, demo, and tag.

> **Bottom line:** all 7 agents (6 AI agents + the Node pipeline) and all 20 functional requirements are implemented and tested locally, including a real-model run on your own photos. Nothing is deployed or written to Atlas yet. **Steps M1–M9 in Part 2 take about 4–5 hours.** M2 (Hugging Face Space) is the one with the longest wait, so start it first.

---

## Contents

- [Part 1 · What was done](#part-1--what-was-done)
  - [1.1 Task-by-task status](#11-task-by-task-status)
  - [1.2 AI service (agents 3–6, pipeline, hosting)](#12-ai-service-agents-36-pipeline-hosting)
  - [1.3 Node API](#13-node-api)
  - [1.4 Website](#14-website)
  - [1.5 Seed data and knowledge base](#15-seed-data-and-knowledge-base)
  - [1.6 Report chapters and logs](#16-report-chapters-and-logs)
  - [1.7 Decisions and deviations you should know about](#17-decisions-and-deviations-you-should-know-about)
  - [1.8 How it was verified](#18-how-it-was-verified)
  - [1.9 Requirements coverage (FR-01 – FR-20)](#19-requirements-coverage-fr-01--fr-20)
- [Part 2 · Manual tasks to close Thu 3 – Sun 6](#part-2--manual-tasks-to-close-thu-3--sun-6)
- [Part 3 · Known limitations and risks](#part-3--known-limitations-and-risks)
- [Part 4 · Ready for Phase C](#part-4--ready-for-phase-c)

---

# Part 1 · What was done

## 1.1 Task-by-task status

✅ = code done and tested · 🟡 = code done, a manual step finishes it · 👤 = only you can do it

| Plan day | Task (from the plan) | Status | Your part (Part 2) |
|---|---|---|---|
| **Thu 3** (8 h) | Reviewer dashboard: all incidents, filters, status changes | ✅ | Review (M1) |
| | Seed script with 10 incidents | 🟡 | Run it on Atlas (M4) |
| | Duplicate agent: distance, time window, embedding similarity, embeddings stored with the incident | ✅ | Review (M1) |
| | Priority agent with per-factor breakdown | ✅ | Review (M1) |
| | Pipeline: one state object through agents 1–4 (5), each step logged to AgentRun; API calls `/analyze` on submit; results on the incident page | ✅ | Review (M1) |
| **Fri 4** (8 h) | Choose AI hosting and deploy the AI service | 🟡 | **Create the Space and deploy (M2)** |
| | Write 30–40 knowledge-base entries | 🟡 | 35 written. **Check the sources (M6)** |
| | Ingest into ChromaDB and build the Recommendation agent | ✅ | Confirm `chroma` on the Space (M2) |
| | Report agent PDF + download button | ✅ | – |
| | Analytics API | ✅ | – |
| | Reviewer category correction | ✅ | – |
| | Full redeploy and end-to-end check | 👤 | M3, M5 |
| **Sat 5** (4 h) | Analytics dashboard: stat cards, Recharts trend, Leaflet hotspot map | ✅ | Look at it with seed data (M5) |
| | Grow the seed to 60–100 demo incidents | 🟡 | `npm run seed:demo` (M4) |
| | Full redeploy | 👤 | M3 |
| **Sun 6** (4 h) | **Review 4** (0.5 h) | 👤 | M8 |
| | Bug fixes from the demo (1 h) | 👤 | After M8 |
| | Code freeze, tag `v1.0-freeze` (0.5 h) | 👤 | M9 |
| | Draft chapter 2 (1.5 h) | 🟡 | Outline with verified core references written. **You write the text (M10)** |
| | Assemble chapter 3 from the Requirements doc (0.5 h) | ✅ | Check against the template (M10) |
| *Not dated in the plan* | FR-20: admin changes a user's role | ✅ | It had no plan day but must exist by code freeze, so it is done |

## 1.2 AI service (agents 3–6, pipeline, hosting)

All new numbers (thresholds, weights, severities) are in `ai-service/app/config.py`, per build rule 4 ("config, not code").

### Agent 3 · Duplicate (FR-12): `app/agents/duplicate.py`

- An earlier report is a candidate only if it is **≤ 100 m away and 0–72 h older**. The Node API pre-filters with MongoDB, and the agent checks both again.
- It is a likely duplicate if **photo similarity ≥ 0.90 (CLIP) OR description similarity ≥ 0.80 (MiniLM)**.
- Output (contract shape plus 2 fields): `isDuplicate, matchId, imageSimilarity, textSimilarity, distanceM, candidatesChecked, reason`. Example `reason`: *"Same photo as a report 44 m away, 2 h earlier"*.
- The agent only **flags** the duplicate and links `duplicateOf`. It never changes the status; the reviewer decides.

### Text embeddings: `app/agents/text_embedder.py`

- `all-MiniLM-L6-v2` (384 numbers) loaded with plain `transformers` plus mean pooling. This avoided `sentence-transformers` and its scipy/scikit-learn DLLs, which Smart App Control could block (issues log #8). It loads in about 5 s.
- Shared by agent 3 (description similarity) and agent 5 (knowledge-base search).

### Agent 4 · Priority (FR-13, NFR-06): `app/agents/priority.py`

`score = Σ weight × value`, with every value between 0 and 1 and the weights adding up to 1:

| Factor | Weight | Value |
|---|---|---|
| issueSeverity | 0.30 | smoke 0.90 · sewage 0.85 · fallen tree 0.75 · water leak 0.70 · mixed waste 0.60 · plastic 0.50 · uncertain 0.50 |
| sensitiveLocation | 0.25 | highest ticked: hospital/school 1.0 · water body 0.9 · homes 0.7 · none 0 |
| affectedArea | 0.25 | small 0.3 · medium 0.6 · large 1.0 |
| recurrence | 0.20 | reports within 200 m in 30 days ÷ 5, capped at 1 |

Bands: **High ≥ 0.70, Medium ≥ 0.40, Low < 0.40**. Worked example (in the tests): smoke near a school, medium area, 3 nearby reports gives 0.27 + 0.25 + 0.15 + 0.12 = **0.79, High**. The reviewer's corrected category, when set, is used instead of the AI's.

### Agent 5 · Recommendation (FR-14): `app/agents/recommend.py`, `app/kb_store.py`

- **Retrieval only, no text generation**, so a recommendation can never be invented. It picks the closest of the 35 entries in `knowledge_base/kb.json` and returns that entry's department, precautions, action steps **and source**, so every item is traceable to one cited source.
- Steps: filter by category (reviewer's correction wins; "uncertain" searches all categories), compare MiniLM vectors, pick the best entry. It also returns `entryKey`, `matchScore`, `retrieval` and `alternatives` for the reviewer and the log.
- **Vector store:** ChromaDB on the Linux host. On Windows, Smart App Control blocks ChromaDB's gRPC DLL (tested, issues log #7), so the same interface falls back to an in-memory cosine search. With 35 entries the ranking is identical. `GET /health` reports which store is live. Without the text model it falls back to word overlap, so it still works in tests.

### Agent 6 · Report (FR-15): `app/agents/report.py`, `POST /report/pdf`

- fpdf2, pure Python. Contents: title band, summary (status, priority, category plus correction, department, dates in IST, location, sensitive places), photo (resized, about 100 KB per PDF), masked description, AI analysis with the priority factor table, recommended action with source, and the full status history. Reporter name and email appear **only when a reviewer downloads** (NFR-04).
- If the photo can't be fetched, the PDF is still produced, with a note.

### Pipeline (FR-18, FR-19): `app/pipeline.py`

- One `state` dict passes through Intake → Vision → Duplicate → Priority → Recommendation. `run_step()` times each agent and **catches its errors**: a failing agent gets a safe fallback (for example `priority: null`), and `runLog` records `ok: false` plus the error. The other agents still run.
- `/analyze` always answers 200 for a valid request, and now adds `totalMs` and an optional request field `reviewerCategory`.

### Hosting (Fri 4 decision): Hugging Face Space, Docker SDK, free CPU basic

| Option | Verdict |
|---|---|
| Render free (512 MB) | ❌ torch + CLIP + MiniLM need about 1.2 GB |
| Hugging Face Space, Docker, CPU basic | Chosen on Fri 4, **then dropped on 7 Dec**: Docker Spaces now need HF PRO |
| **Google Cloud Run (same Dockerfile)** | ✅ **Chosen 7 Dec.** 2 GiB, sleeps when idle, free tier, Linux so ChromaDB works. See [ai-hosting-fix.md](ai-hosting-fix.md) |
| ZeroGPU / PRO | Not needed: CPU inference is about 0.6 s per report |

Files: `ai-service/Dockerfile` (python:3.11-slim, user 1000, port 7860, **both models downloaded at build time** so a cold start doesn't download 700 MB), `.dockerignore`, `space/README.md` (Space metadata), `scripts/deploy_space.ps1` (copies the service into the Space repo and pushes).

## 1.3 Node API

| Endpoint | What it does | FR |
|---|---|---|
| `GET /api/incidents` | Queue with `status, category, band, needsReview, aiStatus, sort, page, limit`. Highest priority first. "Category" uses the reviewer's correction when there is one; "Needs review" hides incidents already corrected | FR-08 |
| `PATCH /api/incidents/:id/status` | `{ to, note, department, duplicateOf? }`. Note required for Rejected/Duplicate; **department required for Assigned**; any move outside the flow → **409 `INVALID_TRANSITION`**. Atomic update guarded by the current status, so two reviewers can't both move it. Sets `resolvedAt`, `reviewedBy`, `assignedDepartment`, and `duplicateOf` (defaults to agent 3's match). Writes a StatusHistory entry | FR-09 |
| `POST /api/incidents/:id/analyze` | Re-run AI: answers **202** at once, runs in the background; 409 `ANALYSIS_RUNNING` if a run started less than 90 s ago | FR-19 |
| `PATCH /api/incidents/:id/category` | Stores `reviewerCategory` (one of the 6 real categories) | FR-16 |
| `GET /api/incidents/:id/report.pdf` | Same access rules as the incident page; streams agent 6's PDF; **502 `AI_UNAVAILABLE`** while the Space is waking | FR-15 |
| `GET /api/analytics/summary` | Total, by status, by category, median resolution days, **AI agreement %**, unresolved High (count + top 20), needs-review and AI-failed counts | FR-17 |
| `GET /api/analytics/trend?weeks=8` | Incidents per category per week (weeks start Monday, IST), zeros filled | FR-17 |
| `GET /api/analytics/hotspots?open=true` | `[{ id, lat, lng, category, band, score, status }]` | FR-17 |
| `GET /api/users?q=`, `PATCH /api/users/:id/role` | Admin only. Role ∈ {citizen, reviewer}; an admin's role and your own can't be changed | FR-20 |
| `GET /api/health/ai` | Wakes the AI host and lists live agents. Open it before a demo | – |

**Background analysis:** `server/src/services/analysisService.js`

1. `createIncident` answers **201 first**, then calls `runAnalysis()` without waiting (the "Order of work").
2. Two `$geoWithin` queries: earlier reports within 100 m / 72 h (with their stored embeddings), and the count within 200 m / 30 days.
3. It sends the **raw** description (agent 1 masks it), then saves the masked description, every `ai.*` field and the embeddings, and writes one **AgentRun** document from `runLog`.
4. Any failure (AI asleep, timeout, 5xx) sets `ai.status = "failed"` and `ai.error`, and writes an AgentRun with `ok: false`. **It never throws, and the report is never lost.**

**Security change:** `requireRole` now **re-reads the role from MongoDB for reviewer/admin routes**. Without this, a reviewer demoted by an admin would keep access for up to 7 days (the token lifetime). Citizen routes stay database-free.

**Schema additions** (`Incident.js`; Mongoose silently drops fields that aren't in the schema): `ai.bestGuess`, `ai.intake {valid, maskedCount, errors}`, `ai.duplicate.{candidatesChecked, reason}`, `ai.priority.basedOnCategory`, `ai.recommendation.{entryKey, matchScore, retrieval, basedOnCategory}`, `ai.error`, `ai.analyzedAt`, and an index on `ai.priority.score`. Update chapter 4's ER/schema table to match.

## 1.4 Website

| Page | Built |
|---|---|
| **Reviewer Queue** `/admin` | Filter bar (Status, Category, Priority, Sort, ☐ Needs review) in one row; filters kept in the URL so Back keeps them; table on desktop, cards on phones; ⚠ icon for Needs review, "Dup?" chip, "AI failed" chip; pagination |
| **Review Incident** `/admin/incidents/:id` | Incident Detail plus a **Reviewer actions** card: *Change status* (offers only the allowed next statuses; note required for Rejected/Duplicate; department pre-filled from the AI recommendation for Assigned; hint to set a category before verifying an uncertain report), *Correct the AI category*, *Re-run AI* (highlighted when AI failed). The page reloads and restarts 5 s polling after each action |
| **Incident Detail** (citizen + reviewer) | **⬇ PDF** button; "Needs review" from the agent; AI's best guess when uncertain; "Corrected by reviewer (AI said …)"; duplicate distance and reason, with a link to the original (reviewers); factor names in plain words plus the total score; knowledge entry and match score (reviewers); AI error text (reviewers) |
| **Analytics** `/admin/analytics` | 4 stat cards (Total, Unresolved High, Median resolution, AI agreement); Recharts weekly line chart, one fixed colour per category from a colour-blind-validated palette, with a legend and a "Trend as table" view; Leaflet hotspot map with dots coloured by band (with a legend, a tooltip, and click to open); Unresolved High table; filters: trend period, unresolved-only map |
| **Users** `/admin/users` | Admin table with search and a role selector; admins and yourself are locked |
| My Reports | Shows the reviewer's corrected category |

`ComingSoon.jsx` was removed (no page uses it any more). Recharts was added; the analytics page is lazy-loaded, so other pages don't download it.

## 1.5 Seed data and knowledge base

**`server/src/seed/seed.js`**

| Command | Result |
|---|---|
| `npm run seed` | 7 demo accounts + **10** incidents (Thu 3) |
| `npm run seed:demo` | **80** incidents over 8 weeks (Sat 5) |
| `npm run seed -- --photos ../ai-service/eval_images` | Uploads up to 4 of your photos per category to Cloudinary `ecoresolve/seed/` (the `uncertain/` folder is never used) |
| `npm run seed -- --analyze` | Afterwards runs the **real** AI pipeline on every demo incident |

- **Safe to re-run:** it deletes only incidents reported by the 4 demo citizens. Accounts: `admin@`, `reviewer1@`, `reviewer2@`, `citizen1@` … `citizen4@ecoresolve.demo`, password **`Demo@2026`** (or `SEED_PASSWORD`).
- **Realistic data:** 8 Chennai localities with hotspot weights (Kodungaiyur and Perungudi dump yards, T. Nagar market, …), status paths that follow the flow with dated history and notes, about 12% wrong AI categories corrected by reviewers (so the agreement % is meaningful), low-confidence reports routed to Needs review, phones and emails in some descriptions (to show masking), and the same random sequence on every run.
- Without `--analyze` the AI results are **synthetic but follow the same rules** (0.45 threshold, priority formula, a kb.json entry). They have no embeddings, so they never match as duplicates. Say so if asked at the review.

**`ai-service/knowledge_base/kb.json`:** **35 entries**, 5 per category including "uncertain", each with 2–5 precautions, 3–6 steps, a department and a source. Validated by `scripts/check_kb.py` and by pytest. `npm run kb:load` copies them into MongoDB's `knowledgeentries`.

## 1.6 Report chapters and logs

| File | What |
|---|---|
| `docs/report/chapter-3-system-analysis.md` | **Assembled:** existing vs proposed system, roles, FR table with *where each is implemented*, NFR table, status flow, feasibility, hardware/software |
| `docs/report/chapter-2-literature-survey.md` | **Outline only:** 7 sections, real core references (CLIP, ViT, Sentence-BERT, MiniLM, RAG, LIME, India's waste rules), what to argue in each, the gap table. You write the prose |
| `docs/learning-log.md` | Lines **22–30 as drafts** (marked) for every new concept |
| `docs/issues-log.md` | #7 ChromaDB DLL blocked, #8 MiniLM without sentence-transformers, #9 3 MB PDF |
| `README.md` | Agents table, seed commands, full API table, Hugging Face Space deploy |
| `tests/postman/…collection.json` | +22 saved requests with tests: Reviewer (11), Analytics (4), Admin (6), AI health (1). DoD #2 |

## 1.7 Decisions and deviations you should know about

| # | Decision | Why | Viva one-liner |
|---|---|---|---|
| D1 | AI host = Docker image; **Google Cloud Run** since 7 Dec (HF Docker Spaces became paid) | Memory; ChromaDB needs Linux | "Render's 512 MB can't hold torch and two models" |
| D2 | ChromaDB on the host, in-memory store on Windows, same interface | Smart App Control blocks grpcio (#7) | "Same `add`/`query` interface; identical results at 35 entries" |
| D3 | MiniLM through `transformers`, not `sentence-transformers` | Fewer native DLLs (#8) | "Mean pooling is all the library does for this model" |
| D4 | Recommendation chooses **one** entry and never generates text | FR-14 "each with a source"; no hallucination | "Retrieval without generation" |
| D5 | Duplicate = photo **OR** text over threshold, inside 100 m / 72 h | Simple to explain; tuned on Thu 10 with 20 built pairs | – |
| D6 | Department **required** when assigning | `assignedDepartment` is in the schema; pre-filled from the AI | – |
| D7 | Role re-checked in the database for reviewer/admin | 7-day JWT would outlive a demotion | – |
| D8 | After a failed AI call the status is `failed`, not `pending` | Matches "Order of work" step 5; the reviewer sees "Re-run AI" | – |
| D9 | The reviewer's category feeds priority and recommendation on the **next** re-run, not instantly | Recomputing needs the AI service, which may be asleep | "Correct, then Re-run AI" (the page says so) |
| D10 | Tag names: `v1.0-freeze` (6 Dec), `v1.0-submission` (20 Dec) | Revised plan wins over the Requirements doc's `v1.0` on 15 Dec | – |

## 1.8 How it was verified

| Check | Result |
|---|---|
| pytest (`ai-service`) | **112 passed** (was 57). New: duplicate 13, priority 15, recommend 10, report 6, pipeline 6, main +5 |
| node:test (`server`) | **63 passed** (was 22). New: rules 17 (status-flow matrix, queue filters, geo, contract, analytics maths), reviewer 21 (401/403 on every new route, demoted reviewer, 400/409/404 paths, PDF 403/502), analysis 3 (success, AI down, AI 500) |
| Client | `npm run lint` clean, `npm run build` OK |
| **Real models on your own photos** (CLIP + MiniLM, local) | 6/6 categories correct (smoke 0.80, sewage 0.63, fallen tree 0.97, water leak 0.50, plastic 0.56, mixed 0.86); about **0.6 s per report**; all 5 steps `ok`; recommendations from the right category |
| Duplicate, real models | Same photo 44 m away, 2 h later → `isDuplicate: true`, image 1.00, text 0.66, `duplicateOf` set |
| **Node ↔ Python contract** (real `aiClient` + `buildAnalyzePayload` + `buildAiUpdate` against the running service) | Masked description, category, priority, 512 + 384 embeddings, AgentRun steps, PDF (30 KB) all correct |
| KB semantic search (`check_kb.py --search`) | 7 sample reports → sensible entries (tyre burning → *smoke-vehicle-tyre-05*, tree on wires → *tree-on-power-line-02*, stagnant water → *uncertain-stagnant-water-02*) |
| Linux dependency resolution | `pip --dry-run --platform manylinux` resolves chromadb 1.5.9 with the pinned torch/transformers/tokenizers (100 packages) |

**Not verified (needs your accounts, see Part 2):** the Docker build on Hugging Face, ChromaDB actually loading on the Space, the MongoDB queries against Atlas (they were covered with mocks; the in-memory MongoDB test was not allowed here), the seed on Atlas, and the pages in a browser with real data.

## 1.9 Requirements coverage (FR-01 – FR-20)

| FR | Status | FR | Status |
|---|---|---|---|
| 01–07 | ✅ Phase A (07 extended) | 14 Recommendation with source | ✅ |
| 08 Queue + filters | ✅ | 15 PDF | ✅ |
| 09 Status flow + notes, 409 | ✅ | 16 Category correction | ✅ |
| 10 Intake | ✅ (Mon 30) | 17 Analytics dashboard | ✅ |
| 11 Vision | ✅ (Tue 1–Wed 2) | 18 Every step logged (AgentRun) | ✅ |
| 12 Duplicate | ✅ | 19 AI down → saved, re-run | ✅ |
| 13 Priority + breakdown | ✅ | 20 Admin role change | ✅ |

---

# Part 2 · Manual tasks to close Thu 3 – Sun 6

Do these **in order**. Run commands in **PowerShell** from `C:\Users\aakas\ecoresolve-ai` unless a step says otherwise. Tick each box when it is done.

| # | Task | Time | Done when |
|---|---|---|---|
| M1 | Review the code, rewrite learning-log 22–30 | 60 min | You can answer the self-check in M1 |
| M2 | Create the Hugging Face Space and deploy the AI service | 30 min + about 15 min build | `/health` on the Space shows `chroma` |
| M3 | Commit, push, PR, merge; set `AI_SERVICE_URL` on Render; redeploy | 20 min | Render API and client "Live" |
| M4 | Seed Atlas and load the knowledge base | 10 min | Queue shows demo incidents |
| M5 | End-to-end check on the live URL (phone + laptop) | 30 min | All 12 checks pass |
| M6 | Verify the 35 knowledge-base sources | 30 min | Every link opens the cited body |
| M7 | Update the hours log | 5 min | Thu 3 – Sun 6 rows filled |
| M8 | Review 4 demo | 30 min | Demo given; comments noted |
| M9 | Bug fixes, then code freeze and tag `v1.0-freeze` | 30–60 min | Tag pushed |
| M10 | Write chapter 2; check chapter 3 | 90 min | Drafts in `docs/report/` |

### ☐ M1 · Review the code (Definition of Done #3), about 60 min

1. Confirm the starting point is green:
   ```powershell
   git branch --show-current                                   # feat/phase-b-thu-sun
   ai-service\.venv\Scripts\python.exe -m pip install -r ai-service\requirements.txt   # adds fpdf2
   ai-service\.venv\Scripts\python.exe -m pytest -q ai-service                         # 112 passed
   npm --prefix server test                                                           # 63 pass
   ```
2. Read these files in this order: `config.py` (new sections) → `agents/duplicate.py` → `agents/priority.py` → `pipeline.py` → `kb_store.py` + `agents/recommend.py` → `agents/report.py` → `server/src/services/analysisService.js` → `controllers/incidentController.js` (`changeStatus`, `parseQueueQuery`) → `middleware/auth.js` → `client/src/pages/ReviewIncident.jsx`.
3. **Self-check, answered aloud:**
   - Why does the AI service need no database? *(Node sends `nearby` with embeddings.)*
   - Why is "OR" used in the duplicate rule, and what happens when MiniLM isn't loaded? *(Photo-only; runLog note.)*
   - Work out the priority for *sewage, near homes, large, 1 nearby report*. *(0.255 + 0.175 + 0.25 + 0.04 = 0.72, High.)*
   - Why can't the Recommendation agent invent advice?
   - What does `findOneAndUpdate({ _id, status: from })` protect against?
   - Why does `createIncident` call `runAnalysis()` **after** `res.status(201)` and without `await`?
   - Why does `requireRole` read the database for reviewers but not for citizens?
4. Rewrite learning-log lines 22–30 in your own words and delete the `DRAFTS` comment above them.

### ☐ M2 · Deploy the AI service, about 45 min + build

> **Update 7 Dec:** Hugging Face now requires PRO for Docker Spaces (the Docker option is greyed out). Follow **[ai-hosting-fix.md](ai-hosting-fix.md)**: Option A, Google Cloud Run, is recommended (`ai-service\scripts\deploy_cloudrun.ps1`). The steps below apply only if you choose Option B (HF PRO).

> Your HF account was created on 10 Nov. CPU basic does not need the 30-day account age; that only matters for ZeroGPU, which we don't use.

1. huggingface.co → **New Space**. Name `ecoresolve-ai` · SDK **Docker** · template **Blank** · hardware **CPU basic · Free** · visibility **Public** (the faculty can open it; no secrets are inside).
2. Settings → Access Tokens → create **`ecoresolve-deploy`** with **Write** permission. Keep it in `ecoresolve-secrets`, never in the repo.
3. Deploy (git asks for your HF username and then a password: paste the **write token**):
   ```powershell
   powershell -ExecutionPolicy Bypass -File ai-service\scripts\deploy_space.ps1 -Space <hf-username>/ecoresolve-ai
   ```
4. Watch the **Logs** tab on the Space. The first build takes about 10–15 min (torch + 2 models). When it shows **Running**, open:
   `https://<hf-username>-ecoresolve-ai.hf.space/health`
   **Expected:** `"modelsLoaded": true`, every agent `live`, **`"recommendation": "chroma"`**, `"knowledgeBaseEntries": 35`.
   - If `recommendation` is `memory`: ChromaDB failed to import on Linux. It still works (same results). Note it in issues log #7, then check the Logs tab for the reason.
   - If the build fails on `pip install`: copy the last 30 log lines into a new issues-log entry and fix the pin.
5. Optional: Space Settings → Variables → `HF_TOKEN` (your **read** token) gives faster model downloads on rebuilds.
6. Write the Space URL in `ecoresolve-secrets` and in the README "live URLs" line.

### ☐ M3 · Commit, merge and redeploy, about 20 min

1. Commit in logical groups (feat → docs):
   ```powershell
   git add ai-service/app/agents/duplicate.py ai-service/app/agents/priority.py ai-service/app/agents/text_embedder.py ai-service/app/pipeline.py ai-service/tests/test_duplicate.py ai-service/tests/test_priority.py ai-service/tests/test_pipeline.py
   git commit -m "feat: Duplicate and Priority agents, MiniLM embedder and agent pipeline"

   git add ai-service/app ai-service/knowledge_base ai-service/tests ai-service/scripts ai-service/space ai-service/Dockerfile ai-service/.dockerignore ai-service/.gcloudignore ai-service/requirements.txt ai-service/.env.example
   git commit -m "feat: knowledge base, Recommendation and Report agents, Docker image for Cloud Run"

   git add server/src server/tests server/package.json server/.env.example
   git commit -m "feat: reviewer queue, status flow, re-run AI, category correction, PDF, analytics and users APIs, seed"

   git add client
   git commit -m "feat: reviewer queue and actions, PDF download, analytics dashboard, users page"

   git add README.md docs tests/postman
   git commit -m "docs: Phase B Thu 3 - Sun 6 report, chapters 2-3 drafts, logs, Postman requests"

   git status        # should be clean
   git push -u origin feat/phase-b-thu-sun
   ```
2. On GitHub, open the PR into `main`, read the diff once, and **merge**. Then run `git checkout main; git pull`.
3. **Render, API web service → Environment:** set `AI_SERVICE_URL=https://ecoresolve-ai-qnotztafla-uc.a.run.app` (no trailing slash), and save. Render redeploys the API. The client redeploys on its own from `main`.
4. Both services show **Live** → open `https://<api>.onrender.com/api/health/ai`. It should return `ok: true` and list the agents.

### ☐ M4 · Seed Atlas and load the knowledge base, about 10 min

From `server/` (it uses `server/.env`, your Atlas):
```powershell
cd server
npm run seed:demo                 # 80 incidents, 7 demo accounts, prints the logins
npm run kb:load                   # 35 entries into knowledgeentries
cd ..
```
- **Optional, better demo:** replace the placeholder images with your own photos: `npm run seed -- --count 80 --photos ..\ai-service\eval_images`. **Privacy:** these upload to Cloudinary and appear on the public site. Use only photos with no faces, house numbers or number plates. The `uncertain/` folder is never used.
- **Optional:** `npm run seed -- --count 80 --analyze` with `AI_SERVICE_URL` in `server/.env` set to the Space runs the real pipeline over every incident (about 2–3 min once the Space is awake). Real embeddings make duplicates possible, but the categories then come from the placeholder images. Use it only together with `--photos`.
- Change the demo password before Review 6 if the site stays public (set `SEED_PASSWORD` and re-run). Never reuse a real password.

### ☑ M5 · End-to-end check on the live URL, about 30 min

> **Done 18 Dec 2026.** All 12 checks pass on the live URL, and so does the Postman run against the Render API. Fixes made along the way:
> - Check 3: the PDF's duplicate row was relabelled "Duplicate check" (issues log #13, PR #8).
> - Check 7: the incident page's Back button now keeps the queue filters (#14).
> - Check 10: a "Based on … category" caption now shows under the priority factors and the recommendation (#15).
> - Check 11: the hotspot map now centres on the median point (#16).
>
> Fixes #14–#16 are client-only, on branch `fix/m5-checks-7-12`. Render redeploys the client after the merge; the AI service and the API are unchanged.

Open `/api/health/ai` first and wait for `ok`. Do 1–6 on your **phone**.

| # | Check | Expect |
|---|---|---|
| 1 | Register a new citizen, then report an issue with a real photo, a phone number in the description, and the "School" box ticked | "Report received"; the page shows "AI is analysing…" |
| 2 | Wait ≤ 30 s on the incident page | Category, confidence, priority badge + "Why High?" factors, recommendation **with a source link**; the phone number shows as `[PHONE]` |
| 3 | Report the **same photo** again from the same spot | Duplicate: "Likely duplicate" (nearest about 0 m) |
| 4 | Tap **PDF** | PDF downloads with photo, factors, recommendation and history |
| 5 | My Reports | Both reports, newest first, with category and status |
| 6 | Log in as `reviewer1@ecoresolve.demo` | Lands on the queue; the phone layout shows cards |
| 7 | Laptop: queue filters (Needs review, Priority High, Category) | List and count change; Back keeps the filters |
| 8 | Open your duplicate report → Change status → **Duplicate** without a note | Button disabled; with a note → status changes, history shows the note, "Open the original" link works |
| 9 | On a Resolved incident, try a move outside the flow with Postman (*Reviewer → Status – move not allowed*) | 409 `INVALID_TRANSITION` |
| 10 | Correct a category, then **Re-run AI** | "Corrected by reviewer"; after the re-run, the captions under "Why …?" and Recommended action read "Based on the reviewer's category: …" (before the re-run, reviewers see them in amber) |
| 11 | Analytics | 4 cards filled, trend lines, hotspot dots around the dump yards and T. Nagar; click a dot → incident |
| 12 | Log in as `admin@ecoresolve.demo` → Users: promote your test citizen to reviewer, then back | Saved; the user sees the new pages after signing in again |

Also run the whole Postman collection against the live API (`baseUrl` = the Render URL). Everything should pass apart from the documented "oneOf" cases. Record any failure as a bug for M9.

### ☐ M6 · Verify the knowledge-base sources, about 30 min

The 35 entries cite **home pages or fact-sheet pages of the real publishers** (MoEFCC, CPCB, CPHEEO, NDMA, WHO, SBM-U, CMWSSB, TNPCB, GCC, TN Forest Dept), because exact document URLs on government sites move often. For each entry in `ai-service/knowledge_base/kb.json`:

1. Open the URL and check that it loads and that the body publishes what the title says.
2. Where you can find the exact document (for example the SWM Rules 2016 PDF on the CPCB/MoEFCC site), replace the URL with it. Keep the title accurate.
3. Read each entry's precautions and steps once. Check they are sensible for Chennai, and rephrase where you would say it differently.
4. Run `ai-service\.venv\Scripts\python.exe ai-service\scripts\check_kb.py`. If you changed anything, commit (`docs: verify knowledge-base sources`), redeploy the Space (M2 step 3), and run `npm --prefix server run kb:load`.

> This matters for the viva: FR-14 promises every recommendation has a source, so the sources must stand up to a click.

### ☐ M7 · Hours log, 5 min

Fill **Actual h / Status / Notes** for Thu 3, Fri 4, Sat 5 and Sun 6 in `docs/hours-log.md` with your real hours, including today's M-steps. Evidence: the commit hashes from M3, the PR number, and this file.

### ☐ M8 · Review 4 demo (target: "All 7 agents end to end on the live URL")

Suggested 10-minute script:
1. *(30 s)* Architecture diagram: React → Express → FastAPI with 6 agents; MongoDB, Cloudinary, HF Space.
2. *(3 min)* Live, on a phone: submit a report with a phone number near a school, show masking, category + confidence, priority "Why High?", and the cited recommendation. Then resubmit the same photo and show the duplicate.
3. *(3 min)* Reviewer: queue filters, Needs review, status flow (show the note rule and a 409 in Postman), category correction + re-run, PDF.
4. *(2 min)* Analytics: cards, trend, hotspots, agreement %.
5. *(1 min)* Reliability: say what happens when the AI is asleep (FR-19). Optionally show an incident with "AI failed" and **Re-run AI**.
6. *(30 s)* Tests: pytest 112, node 63, Postman collection.

**Before the call:** open `/api/health/ai` 2 minutes early, and keep a second browser logged in as the reviewer.

### ☐ M9 · Bug fixes, code freeze, tag (Sun 6 plan)

1. Fix only bugs from M5/M8, each on a short branch, merged the same day.
2. Freeze:
   ```powershell
   git checkout main; git pull
   git tag -a v1.0-freeze -m "Code freeze: all 7 agents and 20 FRs on the live URL (Review 4)"
   git push origin v1.0-freeze
   ```
3. After the freeze only fixes go in (no features), until `v1.0-submission` on 20 Dec.

### ☐ M10 · Chapters 2 and 3, about 90 min

- **Chapter 2:** follow the outline in `docs/report/chapter-2-literature-survey.md`. Check each reference in Zotero, add 4–8 sources of your own, and write the prose yourself.
- **Chapter 3:** read `chapter-3-system-analysis.md` against the MCA template, then insert the status-flow figure (Figure 3.1).
- **Chapter 4 note for Sun 13:** the ER diagram and schema table must include the new `ai.*` fields (Part 1.3).

---

# Part 3 · Known limitations and risks

| # | Item | Impact | Suggested handling |
|---|---|---|---|
| L1 | Until agent 1 runs, the stored description is the citizen's original text (the API keeps a masked copy only after analysis). Only the owner and reviewers can see it | Minor NFR-04 gap while the AI is asleep | Say so in chapter 7, or add a small JS copy of the mask rules in `createIncident` after the freeze if a reviewer raises it |
| L2 | A free Space sleeps when idle; first request after sleep is slow | First analysis can fail with a timeout → `failed` + Re-run AI | Wake `/api/health/ai` before demos; FR-19 already handles it |
| L3 | Seed AI results are synthetic (no embeddings) | Seeded incidents never match as duplicates | Use `--photos --analyze`, or demo duplicates with live reports (M5 step 3) |
| L4 | Thresholds 0.90 / 0.80 for duplicates are starting values | Some misses or false matches | Tune on 20 built pairs on **Thu 10 Dec** (plan), change only `config.py` |
| L5 | Category correction does not recompute priority by itself | The priority shows the AI's category until the re-run | The page says "Re-run AI to refresh"; D9 |
| L6 | The PDF's built-in font covers Latin-1 only | Tamil text would show as "?" | Bundle a Unicode TTF (for example Noto Sans Tamil) in `report.py` if needed (future scope) |
| L7 | Mongo queries were tested with mocks, not a live DB, in this session | A query bug would surface only on Atlas | M5 covers every query path; Rest Assured (Tue 8) adds automated live checks |
| L8 | A promoted citizen keeps the citizen token until they sign in again | Minor inconvenience | The Users page tells the admin |

---

# Part 4 · Ready for Phase C

| Day | What is already prepared |
|---|---|
| Mon 7 · Playwright | Stable demo logins and data from the seed; every flow in M5 is a test candidate; `aria-label`s on the table, filters and map legend |
| Tue 8 · Rest Assured | The Postman "Reviewer / Analytics / Admin" folders list the cases: 401/403 on every role, 400 note rule, **409 transition**, 404, 502 PDF |
| Wed 9 · pytest | **Already done**: masking (36), distance/time window (13), priority formula (15) |
| Thu 10 · Evaluation | `scripts/evaluate_vision.py` (100 photos); for duplicates, call `/analyze` with pairs in `nearby`, since `duplicate.run()` is a pure function, easy to script over 20 built pairs |
| Fri 11 · Chapter 6 | AgentRun documents give per-agent timings (`steps[].ms`, `totalMs`) for the performance table |
