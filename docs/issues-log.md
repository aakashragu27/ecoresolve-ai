# Issues log: problems met during the build

One entry per real problem: what I saw, why it happened, how I fixed it, and what I learned.
Newest entries go at the bottom. This feeds report chapter 5 (Implementation) and the viva.

| # | Date | Step | Issue | Status |
|---|------|------|-------|--------|
| 1 | 14 Nov 2026 | Quick Start | Practice app built inside the project repo | Fixed |
| 2 | 17 Nov 2026 | AI stub · tests | `pytest.exe` blocked by Windows App Control | Fixed |
| 3 | 17 Nov 2026 | AI stub · Node client | `fetch failed` / `ECONNREFUSED` on port 8000 | Fixed |
| 4 | 17 Nov 2026 | AI stub · tests | Starlette warning about `httpx` | Fixed 2 Dec |
| 5 | 2 Dec 2026 | Vision agent · install | PyTorch and `kernels` DLLs blocked by Smart App Control | Fixed |
| 6 | 2 Dec 2026 | Vision agent · tuning | CLIP over-confident, threshold had no effect | Fixed (re-check with own photos) |
| 7 | 7 Dec 2026 | Recommendation agent · install | ChromaDB's gRPC DLL blocked by Smart App Control | Worked around |
| 8 | 7 Dec 2026 | Duplicate agent · install | sentence-transformers not needed for MiniLM | Avoided |
| 9 | 7 Dec 2026 | Report agent | PDF 3 MB because the photo was embedded uncompressed | Fixed |

---

## 1. Practice app built inside the project repo

- **Symptom:** the react.dev Quick Start app was in `client/` (its package name was `quickstart-ecoresolve`). It was committed in the same commit as the Express health API.
- **Cause:** the Vite setup command was run inside `ecoresolve-ai/` instead of `~/practice/`. That breaks the isolation rule QS-NFR-07.
- **Fix:** copied the app to `~/practice/quickstart-ecoresolve`. `client/` is rebuilt as the real Vite + MUI app, so the practice code leaves the repo.
- **Lesson:** keep practice code outside the project, and make one commit per concern (`feat:` API work separate from front-end work). Then the history stays useful as evidence of progress.

## 2. `pytest.exe` blocked by Windows App Control

- **Symptom:** `pytest -v` failed with *"An Application Control policy has blocked this file"*.
- **Cause:** pip creates small, unsigned launcher files such as `.venv\Scripts\pytest.exe` and `uvicorn.exe`. Windows 11 Smart App Control blocks unsigned executables. `python.exe` is signed, so it is allowed.
- **Fix:** run tools through Python: `python -m pytest -v` and `python -m uvicorn app.main:app --reload --port 8000`. All 4 tests passed. Smart App Control was left on, because once it is turned off it cannot be turned back on without reinstalling Windows.
- **Lesson:** `python -m <tool>` always uses the active venv's interpreter, so it is the safer habit on any machine.

## 3. `fetch failed` / `ECONNREFUSED` from the Node API

- **Symptom:** the `aiHealth()` check in `server/src/services/aiClient.js` failed with `ECONNREFUSED` on `::1:8000` and `127.0.0.1:8000`.
- **Cause:** the FastAPI service was not running, so nothing was listening on port 8000. The code and `AI_SERVICE_URL` were correct. (`localhost` resolves to both the IPv6 and the IPv4 address, which is why there were two errors.)
- **Fix:** run the AI service in its own terminal and keep it open (`python -m uvicorn …`), then run the Node check in a second terminal. It returned `{ ok: true, modelsLoaded: false, mode: 'stub' }`.
- **Lesson:** this is exactly the failure FR-19 plans for. The AI service can be down, so `POST /api/incidents` catches the error, saves the incident anyway and sets `ai.status = "failed"`. A citizen's report is never lost.

## 4. Starlette deprecation warning (fixed 2 Dec)

- **Symptom:** the tests pass with one warning: *"Using `httpx` with `starlette.testclient` is deprecated; install `httpx2` instead."*
- **Cause:** a newer Starlette release changed the HTTP library its test client prefers.
- **Decision:** leave it for now. It is a notice, not a failure. Review it in week 3, when the AI service gets its real libraries (CLIP, sentence-transformers, ChromaDB).
- **Update 2 Dec:** fixed. `httpx2` is now pinned in `requirements.txt`, and the test run shows no warnings.

## 5. PyTorch and `kernels` DLLs blocked by Smart App Control

- **Symptom:** loading CLIP failed with *"OSError: [WinError 4551] An Application Control policy has blocked this file. Error loading ...torch\lib\c10.dll"*. After changing the torch version, it failed again with *"ImportError: DLL load failed while importing _rust"* from the `kernels` package.
- **Cause:** Smart App Control (see #2) also checks DLLs, and it trusts files partly by reputation. The newest torch build (2.15.0) and the Rust extension in `kernels`, which transformers 5.x requires, were blocked. This time `python -m` does not help, because the DLL is loaded inside Python.
- **Fix:** tested versions in a throw-away venv. `torch==2.9.1+cpu` loads. `transformers==4.57.6` is the last 4.x release; it does not need `kernels` and has the same CLIP code. Both are now pinned in `requirements.txt`. CLIP then loaded in 8 s (first time 190 s, including the 600 MB download).
- **Lesson:** pin exact versions once a combination works, and write down why. Hosting on Linux (Fri 4 Dec) is not affected, but the pins keep local and hosted runs identical.

## 6. CLIP over-confident, so the 0.45 threshold changed nothing

- **Symptom:** on a 28-photo check set (public Wikimedia Commons photos, 4 per category), wrong answers still scored 0.70–0.90. The threshold sweep gave identical results for every threshold from 0.30 to 0.55.
- **Cause:** CLIP multiplies similarities by its trained scale (100) before the softmax. That makes the top score close to 1 even when two categories are almost tied.
- **Fix:** added `VISION_LOGIT_SCALE = 50` to `config.py` (a softer softmax). Accuracy stayed at 20/28, and wrong auto-accepted results fell from 7 to 4, because those now go to Needs review (3 reviews became 7). 0.45 is now the balance point of the sweep. Prompt changes alone, and scoring each catch-all prompt separately, did not help (20/28 and 19/28).
- **Lesson:** a threshold only works if the scores are calibrated. Check how the confidences are spread before tuning the threshold. Re-run with my own 20 photos, because 28 public photos with noisy labels are only a first check.
- **Update 5 Dec (own photos, 25):** before tuning, accuracy 19/25, Needs review 5, wrong auto-accepted 5. After 5 prompt changes (fallen tree, smoke, water leak, sewage reworded, catch-all; one change reverted), accuracy 23/25, Needs review 5, wrong auto-accepted 2. Threshold kept at 0.45: the sweep now peaks there (92%; 0.40 gives 88%, 0.50 gives 88%). Scale kept at 50. Details: docs/report/vision-evaluation-notes.md, Run 2.

## 7. ChromaDB's gRPC DLL blocked by Smart App Control

- **Symptom:** `import chromadb` failed with *"ImportError: DLL load failed while importing cygrpc: An Application Control policy has blocked this file"* (tested in a throw-away venv with chromadb 1.5.9).
- **Cause:** ChromaDB pulls in `grpcio` (for OpenTelemetry), whose compiled module is blocked by Smart App Control, the same mechanism as #5.
- **Fix:** `app/kb_store.py` has two stores with the same `add()`/`query()` methods: `ChromaStore` (used when ChromaDB imports, which is the case on the Linux host) and `MemoryStore` (plain-Python cosine search, used on Windows and in the tests). `KB_BACKEND=auto` picks ChromaDB if it can. `requirements.txt` installs ChromaDB only on non-Windows (`; sys_platform != "win32"`). A Linux dry-run resolve (`pip install --dry-run --platform manylinux…`) confirmed that chromadb 1.5.9 installs alongside the pinned torch 2.9.1, transformers 4.57.6 and tokenizers 0.22.2. `GET /health` shows which store is live (`"recommendation": "chroma"` on the host).
- **Lesson:** with 35 entries the two stores return the same ranking, so the fallback costs nothing. Keep the interface small so a library can be swapped without touching the agent.

## 8. sentence-transformers not needed for MiniLM

- **Risk (from the 2 Dec status, risk #1):** `sentence-transformers` brings scipy and scikit-learn, two more packages with native DLLs that Smart App Control might block.
- **Fix:** `app/agents/text_embedder.py` loads `sentence-transformers/all-MiniLM-L6-v2` with plain `transformers` (`AutoTokenizer` + `AutoModel`) and does the mean pooling itself, which is all sentence-transformers does for this model. It loaded first time; 384 numbers per text; "plastic dumped near school" vs "plastic waste near the school gate" = 0.80, vs "tree fell on road" = 0.25.
- **Lesson:** check what a library actually does before adding it; sometimes it is 10 lines.

## 9. PDF 3 MB because the photo was embedded uncompressed

- **Symptom:** the first incident PDF with a photo was 3.0 MB.
- **Cause:** fpdf2 stores a PIL image losslessly. A local test photo was not resized (only Cloudinary URLs get the 640 px copy).
- **Fix:** the Report agent shrinks the photo to 800 px and re-encodes it as JPEG (quality 80) before embedding. The same PDF is now 100 KB.

## 10. Hugging Face Docker Spaces now need a paid plan

- **Symptom (7 Dec):** on huggingface.co/new-space, Gradio and Docker show **Paid** and are disabled: "Gradio and Docker Spaces require a paid plan. Static Spaces stay free for everyone."
- **Cause:** a Hugging Face policy change in 2026, not my account. Static Spaces can't run Python.
- **Fix:** kept the Dockerfile and deployed it to Google Cloud Run instead (`ai-service/scripts/deploy_cloudrun.ps1`, 2 GiB, min 0 / max 1 instances). The models measured about 600 MB after loading. Result (9 Dec): deployed to `https://ecoresolve-ai-qnotztafla-uc.a.run.app`, build `SUCCESS`; `/health` shows `modelsLoaded: true`, every agent live, `recommendation: chroma`, 35 KB entries. A cold start took **78 s**, longer than the 60 s timeout on Node to AI, so the first analysis after idle can fail, and Re-run AI (FR-19) recovers it. Wake the service before demos.
- **Lesson:** free tiers change without warning. Packaging the service as a plain Docker image meant switching hosts needed no code change.

## 11. Cloud Run source deploy: 403 "default service account is missing required IAM permissions"

- **Symptom (8 Dec):** `deploy_cloudrun.ps1` failed at `gcloud run deploy` with `PERMISSION_DENIED: Build failed because the default service account is missing required IAM permissions ... Grant the caller the roles/serviceusage.serviceUsageConsumer role`. No Cloud Build run appeared, because the request was refused before the build.
- **Cause:** source deploys build as the Compute Engine default service account (`<number>-compute@developer.gserviceaccount.com`). New Google Cloud projects no longer give it the Editor role automatically, so it had **no roles**: confirmed with `gcloud projects get-iam-policy`.
- **Fix:** grant it `roles/run.builder` and `roles/serviceusage.serviceUsageConsumer`. The deploy script now does this on every run. Result: the deploy on 8 Dec at 22:37 succeeded with the roles granted.
- **Lesson:** the full error was in the local gcloud log (`%APPDATA%\gcloud\logs`), not in Cloud Build, because the build never started.

## 12. A7 end-to-end check on a phone: first analysis and first PDF fail after idle

- **Symptom (9 Dec):** a report submitted from a phone showed "AI analysis could not run yet"; the PDF downloaded only on the second click; Add photo opened only the camera; the PDF showed the location as `11.00416, 77.10859 (lat, lng)` and had no recommendation.
- **Cause:** Cloud Run logs showed cold starts of **77-141 s** (CLIP load 58-81 s). `/analyze` at 15:28:58 answered `200` after **107 s**, but Node gives up at 60 s, so the run was stored as failed. The first PDF request queued behind the same cold start and also hit the 60 s timeout. The camera-only picker came from `capture="environment"`. The PDF had no recommendation because the analysis had failed.
- **Fix:** Node wakes the AI service (`/health`, 240 s budget) before `/analyze` and `/report/pdf`, retries cold-start errors (3 tries), and a sweeper re-runs failed or stuck analyses every 5 min. Cloud Run timeout raised to 300 s; the image runs Hugging Face in offline mode. Separate Take photo / Upload from device buttons, with large photos resized in the browser. Place names from OpenStreetMap Nominatim are stored on the incident and shown on the page and in the PDF. The PDF always has a Recommended action section, each part citing its source, retrieved on demand when the stored analysis has none.
- **Lesson:** "works when warm" isn't the same as "works on first use". Test after the service has been idle for 15 min, not right after a deploy.

## 13. M5 check 3: the PDF's "Duplicate" row reads like the report's status

- **Symptom (14 Dec):** after reporting the same photo twice (#C71C0B, then #C71C0E), the web page showed "Likely duplicate" for #C71C0E, but both downloaded PDFs showed a bold **Duplicate** row in the AI analysis section, which looked like the report's status was Duplicate.
- **Cause:** not wrong data. Both PDFs (`incident-C71C0B.pdf` and `incident-C71C0B (1).pdf`) were for the original report #C71C0B, which Atlas stores as `isDuplicate: false`; their score 0.735 and recurrence 0.40 match only #C71C0B (#C71C0E has 0.775 and 0.60). The PDF correctly said "No similar report nearby". The confusion came from the label: "Duplicate" is also one of the 7 statuses, which the same PDF shows under Summary → Status and in the status history.
- **Fix:** Report agent (`report.py`): the row is now **Duplicate check**, and its value is a full sentence from agent 3: "Not a duplicate - No earlier report within 100 m and 72 h", or "Likely duplicate of report #C71C0B (0 m away). Same photo as a report 0 m away, 0 h earlier", plus "Confirmed by a reviewer" once the status is Duplicate. A missing match id or distance no longer prints "None". 4 new pytest cases; 122 passed.
- **Lesson:** a label that repeats a status name reads as that status. Check which incident a downloaded file belongs to (its filename carries the short id) before comparing it with a page.

## 14. M5 check 7: the incident page's Back button dropped the queue filters

- **Symptom (found while preparing M5 check 7, 15 Dec; fixed 18 Dec):** with *Needs review + Priority High + a category* set on the reviewer queue, opening an incident and pressing the browser's Back returns to the filtered list, but the **← Back** button on the incident page opens the unfiltered queue.
- **Cause:** the filters live in the URL (`/admin?needsReview=true&band=High…`), so browser history keeps them. The page's Back button, however, was a fixed link to `/admin` (`ReviewIncident` passes `backTo="/admin"`).
- **Fix:** the queue passes its query string as router state (`queueSearch`) on every row, card and category link. `IncidentDetail` uses it for the Back button (`/admin?<filters>`) and passes it on through "Open the original #…", so the filters survive that hop too. If the page is opened any other way (hotspot map, a pasted link), Back still goes to `/admin`.
- **Lesson:** "Back keeps the filters" has two meanings: the browser's Back and the page's own Back. Test both.

## 15. M5 check 10: "based on" the corrected category was not visible on the page

- **Symptom (found while preparing M5 check 10, 15 Dec; fixed 18 Dec):** after *Correct the AI category* and *Re-run AI*, the check expects priority and recommendation to say they are "based on" the new category. The page shows no such text, so it could only be confirmed indirectly (the severity value in the factor table, the department, the knowledge entry key) or in the PDF and the API JSON.
- **Cause:** agents 4 and 5 already return `basedOnCategory`, and Node stores it (`ai.priority.basedOnCategory`, `ai.recommendation.basedOnCategory`), but the React page never displayed it. Only the PDF printed it.
- **Fix:** `IncidentDetail.jsx` shows a caption under the "Why High?" factor table and in the Recommended action card: "Based on the reviewer's category: Sewage" or "Based on the AI's category: Plastic". If a reviewer has corrected the category but not yet re-run the AI (D9), reviewers see the caption in amber with "Re-run AI to use the reviewer's category (…)".
- **Lesson:** a value that exists only in the API isn't evidence a viewer can see. Make every claim in a manual check visible on the page that the check uses.

## 16. M5 check 11: hotspot map centred off Chennai

- **Symptom (found while preparing M5 check 11, 15 Dec; fixed 18 Dec):** the analytics hotspot map can open off the Chennai clusters (Kodungaiyur, Perungudi, T. Nagar), pushing the dots towards the edge of the view.
- **Cause:** the map centred on the **mean** of all points. The live test reports from checks 1–3 were made about 450 km away (11.00, 77.11) and pulled the mean towards them.
- **Fix:** `Analytics.jsx` centres on the **median** latitude and longitude, which a few outliers don't move. Zoom stays 11.
- **Lesson:** use a robust statistic (median) for a view's centre when real data can include stray points.

---

## Template for new entries

```
## N. <short title>

- **Symptom:** what I saw (the exact error message)
- **Cause:** why it happened
- **Fix:** what I changed, and how I confirmed it works
- **Lesson:** what I would do differently, or how it links to a requirement
```
