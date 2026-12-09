# EcoResolve AI

Environmental incident reporting and resolution platform. A citizen reports an issue with a
geotagged photo; an AI pipeline categorises, de-duplicates and prioritises it; a reviewer
routes it to the right department and tracks it to resolution.

## Repository layout

```
client/       React + Vite + MUI frontend (plain JavaScript)
server/       Node + Express + Mongoose API
ai-service/   Python 3.11 + FastAPI: the 6 AI agents (Docker image for a Hugging Face Space)
tests/        postman, e2e-playwright (TypeScript), api-restassured (Java/Maven/TestNG)
docs/         diagrams, report chapter drafts, learning-log.md, issues-log.md
```

## Local setup

Run the API and the client in two terminals.

### Server (http://localhost:4000)

```bash
cd server
cp .env.example .env   # fill MONGODB_URI, JWT_SECRET, CLOUDINARY_*
npm install
npm run dev            # restarts on file changes
npm test               # node:test + supertest, no database needed
npm run seed           # demo accounts + 10 demo incidents (needs MONGODB_URI)
npm run seed:demo      # 80 demo incidents for the analytics dashboard
npm run seed -- --photos ../ai-service/eval_images   # use your own photos (uploads to Cloudinary)
npm run seed -- --analyze                            # then run the real AI pipeline on each
npm run kb:load        # copy ai-service/knowledge_base/kb.json into MongoDB
```

The seed only touches its own 7 accounts (`*@ecoresolve.demo`, password `Demo@2026` or
`SEED_PASSWORD`) and the incidents they reported; real users' data is never deleted.

### Client (http://localhost:5173)

```bash
cd client
npm install
npm run dev            # /api is proxied to localhost:4000, so no .env is needed locally
npm run build          # production build to client/dist
npm run lint           # oxlint
```

### AI service (http://localhost:8000)

```bash
cd ai-service
python -m venv .venv && .venv\Scripts\activate
python -m pip install -r requirements.txt   # includes CPU-only torch + CLIP (about 1 GB)
copy .env.example .env                       # add HF_TOKEN (optional, faster downloads)
python -m uvicorn app.main:app --reload --port 8000   # first start downloads CLIP (~600 MB)
python -m pytest -v                          # no model needed, runs in under a second
```

Set `LOAD_MODELS=0` in `.env` to start without models (fast API checks; vision then returns
"Needs review" and recommendations use keyword search). All six agents are live:

| # | Agent | File | How |
|---|---|---|---|
| 1 | Intake | `app/agents/intake.py` | validation + masking of phones, emails, ID numbers |
| 2 | Vision | `app/agents/vision.py` | CLIP ViT-B/32 zero-shot, 0.45 threshold → Needs review |
| 3 | Duplicate | `app/agents/duplicate.py` | 100 m / 72 h window, photo ≥ 0.90 or text ≥ 0.80 (MiniLM) |
| 4 | Priority | `app/agents/priority.py` | weighted sum of 4 factors, High ≥ 0.70, Medium ≥ 0.40 |
| 5 | Recommendation | `app/agents/recommend.py` | retrieval from `knowledge_base/kb.json` (ChromaDB on Linux, in-memory on Windows) |
| 6 | Report | `app/agents/report.py` | PDF with fpdf2, on demand at `POST /report/pdf` |

`app/pipeline.py` passes one state object through agents 1–5 and logs each step. Every number
(thresholds, weights, prompts) lives in `app/config.py`.

```bash
python scripts/evaluate_vision.py --sweep   # Vision accuracy on eval_images/ (own photos)
python scripts/check_kb.py --search         # validate kb.json and try sample recommendations
```

### API requests

`tests/postman/ecoresolve-api.postman_collection.json` has a saved request with tests for every
endpoint built so far. Run **Auth → Register** or **Login** first; it stores `{{token}}` for the rest.

## API

| Method | Path | Who |
|---|---|---|
| GET | `/api/health` | anyone |
| GET | `/api/health/ai` (wakes the AI host, lists live agents) | anyone |
| POST | `/api/auth/register` | anyone |
| POST | `/api/auth/login` | anyone |
| GET | `/api/auth/me` | signed in |
| POST | `/api/incidents` (multipart, field `photo`) | citizen |
| GET | `/api/incidents/mine` | citizen |
| GET | `/api/incidents?status=&category=&band=&needsReview=true&sort=newest&page=` | reviewer |
| GET | `/api/incidents/:id` | owner or reviewer |
| PATCH | `/api/incidents/:id/status` `{ to, note, department }` (409 if not allowed) | reviewer |
| POST | `/api/incidents/:id/analyze` (re-run AI, 202) | reviewer |
| PATCH | `/api/incidents/:id/category` `{ category }` | reviewer |
| GET | `/api/incidents/:id/report.pdf` | owner or reviewer |
| GET | `/api/analytics/summary`, `/trend?weeks=8`, `/hotspots?open=true` | reviewer |
| GET | `/api/users?q=` | admin |
| PATCH | `/api/users/:id/role` `{ role: citizen \| reviewer }` | admin |

Errors always look like `{ "error": { "code": "...", "message": "...", "details": { } } }`.

## Deploying to Render

Both services deploy from `main`.

**API: Web Service**

| Setting | Value |
|---|---|
| Root Directory | `server` |
| Runtime | Node |
| Build Command | `npm install` |
| Start Command | `npm start` |
| Health Check Path | `/api/health` |
| Environment | `MONGODB_URI`, `JWT_SECRET`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `AI_SERVICE_URL`, `CLIENT_URL` (the Static Site URL) |

**Client: Static Site**

| Setting | Value |
|---|---|
| Root Directory | `client` |
| Build Command | `npm install && npm run build` |
| Publish Directory | `dist` |
| Environment | `VITE_API_URL` = the Web Service URL, without `/api` |
| Redirects/Rewrites | Source `/*`, Destination `/index.html`, Action **Rewrite** |

The rewrite rule is required: without it, refreshing `/my-reports` or opening a shared incident
link returns 404, because those routes exist only in React Router.

Order: create the Web Service first, copy its URL into the Static Site's `VITE_API_URL`, then
copy the Static Site's URL into the Web Service's `CLIENT_URL` and redeploy the API.

**AI service: Google Cloud Run (recommended)**

Hugging Face now requires PRO for Docker Spaces, so the same Docker image goes to Cloud Run
(free tier, 2 GiB). Install the Google Cloud CLI, `gcloud auth login`, `gcloud config set project <id>`, then:

`powershell -ExecutionPolicy Bypass -File ai-service\scripts\deploy_cloudrun.ps1`

Set the printed URL as `AI_SERVICE_URL` on the Render API. Full steps and alternatives:
[docs/progress/ai-hosting-fix.md](docs/progress/ai-hosting-fix.md).

**AI service: Hugging Face Space (Docker, needs HF PRO)**

Render's free 512 MB is too small for torch + CLIP + MiniLM, so the AI service runs as a
Docker Space (free CPU basic). `ai-service/Dockerfile` bakes both models into the image.

1. On huggingface.co: New Space → SDK **Docker** → **Blank** → hardware **CPU basic**.
2. From the repo root: `powershell -ExecutionPolicy Bypass -File ai-service\scripts\deploy_space.ps1 -Space <user>/<space>`
   (git asks for your HF username and a token with **write** permission).
3. When the Space shows *Running*, open `https://<user>-<space>.hf.space/health`:
   every agent should be `live` and `recommendation` should be `chroma`.
4. On the Render API, set `AI_SERVICE_URL` to that URL (no trailing slash) and redeploy.

A free Space sleeps after a period without traffic. Open `/api/health/ai` a minute before a demo.

