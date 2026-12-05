# Learning log — react.dev Quick Start (Session A · Fri 13 Nov 2026)

1. **Creating and nesting components** — a component is a function returning markup; its name must start with a capital letter, and `App` nests `TopBar`, `Hero`, `ServiceCards`, `CategoryList`, `IncidentPreview` and `Footer` like HTML tags.
2. **Writing markup with JSX** — JSX is stricter than HTML: `className` not `class`, every tag closed (`<img />`), one root per component, using `<>…</>` when I need no wrapper div.
3. **Adding styles** — styles go in plain CSS and attach through `className`; putting EPA tokens in `:root` CSS variables means changing `--color-primary` recolours every button at once.
4. **Displaying data** — curly braces `{ }` escape back into JavaScript inside JSX, so `{title}` and `src={incident.image.url}` read values from `site.js` and the mock.
5. **Conditional rendering** — use `cond ? <A/> : <B/>` for either/or (Login vs "Hi, name" + Logout) and `cond && <A/>` for show/hide ("Needs review" when confidence < 0.45).
6. **Rendering lists** — `array.map()` turns data into elements; each needs a stable, unique `key` (`c.id`) so React can match items between renders — never the array index for data that can change.
7. **Responding to events** — pass the handler, don't call it: `onClick={handleReport}` runs on click, while `onClick={handleReport()}` would run during render.
8. **State, Hooks and sharing data** — `useState` gives a component memory; two `ReportCounter`s with their own state count separately, so I lifted `count` into `IncidentPreview` and passed `count` + `onClick` down as props so both move together.
9. **Express health API** — `index.js` loads `.env` with dotenv, connects to Atlas with `mongoose.connect` before `app.listen`, and `GET /api/health` returns `{ ok: true }`, which Render uses to wake the sleeping free-tier service.
10. **FastAPI stub** — Pydantic models check the /analyze request against the contract (bad input → 422), and /analyze returns fixed JSON in the final shape, so the Node API is built against it now and each agent replaces only its own key in week 3.

## Phase A (Wed 25 – Sun 29 Nov 2026)

11. **Vite + MUI app shell** — `main.jsx` wraps the app in `ThemeProvider` (green `#2E7D32`, teal `#00796B`, Roboto), `BrowserRouter` and `AuthProvider`; `App.jsx` declares the 10 routes inside one `Layout` route whose `<Outlet />` shows the current page, and signed-in pages are `lazy()`-loaded so the first download is smaller.
12. **Mongoose models** — a schema turns the Requirements doc's tables into rules Mongoose enforces on save (`required`, `enum`, `minlength`); `select: false` hides `passwordHash`, `descriptionRaw` and the embeddings unless a query asks for them, and the `2dsphere` index on `location` is what makes "within 100 m" queries possible.
13. **Register and login** — bcrypt stores a salted one-way hash, so the password itself is never saved; login compares with `bcrypt.compare` and signs a JWT holding only the user id and role, valid for 7 days, and the same "Email or password is incorrect" message for both mistakes hides which emails exist.
14. **Auth middleware and roles** — `requireAuth` reads `Authorization: Bearer <token>` and verifies the signature (401 if missing or expired), then `requireRole('citizen')` returns 403 for the wrong role; the server enforces FR-03, while `ProtectedRoute` on the client only hides pages for convenience.
15. **Photo upload** — Multer keeps the photo in memory (`memoryStorage`), rejects anything that is not JPG/PNG or is over 5 MB, and the buffer is streamed to Cloudinary; MongoDB stores only the returned URL, because Render's disk is wiped on every deploy.
16. **Report form** — the form sends `multipart/form-data` built with `FormData`; location starts from `navigator.geolocation` and the Leaflet pin can be dragged or placed by tapping, and the same validation rules run in the browser (instant feedback) and on the API (the real check).
17. **Incident page polling** — `useEffect` fetches the incident and, while `ai.status` is `"pending"`, schedules another fetch every 5 s with `setTimeout`; the cleanup function cancels the timer when the page closes, so no request runs after the user leaves.

## Phase B (Mon 30 Nov – Sun 6 Dec 2026)

18. **Intake agent (masking)** — regular expressions find emails, Indian phone numbers and ID-like numbers (Aadhaar, PAN, voter ID, any 9+ digit run) and replace them with `[EMAIL]`, `[PHONE]`, `[ID]`; the rules run in a fixed order, most specific first, so a 12-digit Aadhaar is never half-masked as a phone, and pytest cases also prove that ordinary numbers (pincodes, dates, ward numbers) are left alone.
19. **Vision agent (CLIP zero-shot)** — CLIP turns the photo and each category sentence into 512-number vectors in the same space; cosine similarity says how well each sentence fits, and softmax turns the 7 similarities into scores that add to 1. Several prompts per category are averaged ("prompt ensembling"), and a catch-all class catches photos with no issue at all. No training data is needed, which is what "zero-shot" means.
20. **Confidence threshold and Needs review** — if the top score is below 0.45, or the catch-all wins, the category becomes `uncertain` and `needsReview` is set, so a person decides; the best real guess is still shown. Tuning on 2 Dec showed CLIP's own softmax scale (100) is over-confident (wrong answers at 0.70–0.90), so `VISION_LOGIT_SCALE = 50` in `config.py` makes the threshold actually catch shaky results.
21. **Failure never blocks a report** — if the photo cannot be downloaded or CLIP is not loaded, the Vision agent returns `uncertain` + Needs review and the error goes into `runLog`, while `/analyze` still answers 200; this is FR-19 inside the AI service.
