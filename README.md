# EcoResolve AI

Environmental incident reporting and resolution platform. A citizen reports an issue with a
geotagged photo; an AI pipeline categorises, de-duplicates and prioritises it; a reviewer
routes it to the right department and tracks it to resolution.

## Repository layout

```
client/       React + Vite + MUI frontend (plain JavaScript)
server/       Node + Express + Mongoose API
ai-service/   Python 3.11 + FastAPI agent pipeline (agents 1-2 live, 3-6 to come)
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
```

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

Set `LOAD_MODELS=0` in `.env` to start without CLIP (fast API checks; vision then returns
"Needs review"). Agents live so far: **1 Intake** (masking + validation) and **2 Vision**
(CLIP zero-shot). Agents 3–5 still return the fixed stub values.

**Evaluate / tune the Vision agent** on your own labelled photos
(see `ai-service/eval_images/README.md`):

```bash
python scripts/evaluate_vision.py --sweep
```

Prompts, the 0.45 threshold and the softmax scale live in `app/config.py`. Change them there,
then re-run the script.

### API requests

`tests/postman/ecoresolve-api.postman_collection.json` has a saved request with tests for every
endpoint built so far. Run **Auth → Register** or **Login** first; it stores `{{token}}` for the rest.

## API so far

| Method | Path | Who |
|---|---|---|
| GET | `/api/health` | anyone |
| POST | `/api/auth/register` | anyone |
| POST | `/api/auth/login` | anyone |
| GET | `/api/auth/me` | signed in |
| POST | `/api/incidents` (multipart, field `photo`) | citizen |
| GET | `/api/incidents/mine` | citizen |
| GET | `/api/incidents/:id` | owner or reviewer |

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
