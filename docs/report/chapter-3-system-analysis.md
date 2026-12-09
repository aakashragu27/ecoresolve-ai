# Chapter 3: System Analysis

> Assembled 7 Dec 2026 from the *Requirements & Development Strategy* doc (10 Nov), updated to match the code frozen at `v1.0-freeze`. Where the build refined a requirement, the refinement is noted in *italics*. Check the wording and numbering against the university MCA template.

## 3.1 Existing system

Environmental complaints in Chennai are made today by phone, in person at the ward office, or through general grievance portals and apps. In each of these:

- the report often has no photograph and no exact location;
- the same problem is reported many times by different people, and each report is handled separately;
- a person reads, classifies, prioritises and routes every report by hand;
- issues near schools, hospitals or water bodies are not automatically treated as more urgent;
- the citizen rarely learns what happened to the report.

## 3.2 Proposed system

EcoResolve AI is a mobile-friendly website on which a citizen reports an issue with one geotagged photo. A pipeline of six AI agents then validates the report and masks personal data, recognises the category from the photo, detects likely duplicates, computes an explainable priority, and attaches cited guidance from a curated knowledge base. A reviewer works through a queue sorted by priority, moves each report along a fixed status flow, and can correct the AI. An analytics dashboard shows hotspots and trends, and any incident can be downloaded as a PDF.

## 3.3 Users and roles

| Role | Can do |
|---|---|
| Citizen | Register, sign in, report an issue, see their own reports and download their PDFs |
| Reviewer | Everything on all incidents: queue with filters, status changes, category correction, re-run AI, analytics |
| Admin | Everything a reviewer can, plus change a user's role between citizen and reviewer |

## 3.4 Functional requirements

| ID | Requirement | Role | Where it is implemented |
|---|---|---|---|
| FR-01 | Register with name, email, password. Passwords stored as bcrypt hashes | Citizen | `authController.register` |
| FR-02 | Log in and receive a JWT valid for 7 days. Log out clears it | All | `authController.login`, `AuthContext` |
| FR-03 | Pages are protected by role. A citizen cannot open reviewer pages or APIs | All | `requireRole`, `ProtectedRoute`. *Reviewer and admin roles are re-checked in the database on each request, so a demoted reviewer loses access at once* |
| FR-04 | Submit an issue with one photo (JPG/PNG, max 5 MB), description (20 to 1000 characters), map location, sensitive-location tick boxes and affected area | Citizen | `ReportIssue.jsx`, `validateIncidentInput` |
| FR-05 | Location defaults to browser GPS and can be adjusted with a draggable pin | Citizen | `MapPicker.jsx` |
| FR-06 | See "My Reports" with status, category and date, newest first | Citizen | `MyReports.jsx` |
| FR-07 | Open an incident and see its photo, AI results, recommendation and status history | Citizen, Reviewer | `IncidentDetail.jsx` |
| FR-08 | Reviewer sees all incidents with filters for status, category, priority and "Needs review" | Reviewer | `ReviewerQueue.jsx`, `GET /api/incidents` |
| FR-09 | Reviewer changes status along the allowed flow, with a mandatory note for Rejected and Duplicate | Reviewer | `PATCH /api/incidents/:id/status`, 409 on any other move |
| FR-10 | Intake agent validates the report and masks phone numbers, emails and ID-like numbers | System | `agents/intake.py` |
| FR-11 | Vision agent assigns one of 7 categories with a confidence. Below 0.45 sets "Needs review" | System | `agents/vision.py` |
| FR-12 | Duplicate agent flags a likely duplicate and links the original incident | System | `agents/duplicate.py` |
| FR-13 | Priority agent computes a 0 to 1 score, a High/Medium/Low band and a per-factor breakdown | System | `agents/priority.py` |
| FR-14 | Recommendation agent shows precautions, department and action steps, each with a source | System | `agents/recommend.py`, `knowledge_base/kb.json` |
| FR-15 | Download a PDF incident report | Citizen, Reviewer | `agents/report.py`, `GET /api/incidents/:id/report.pdf` |
| FR-16 | Reviewer corrects the AI category. The correction is stored for the agreement metric | Reviewer | `PATCH /api/incidents/:id/category` |
| FR-17 | Analytics dashboard: hotspot map, category trend by week, median resolution time, AI-vs-reviewer agreement %, unresolved High list | Reviewer | `Analytics.jsx`, `/api/analytics/*` |
| FR-18 | Every agent step is logged with input summary, output, duration and errors | System | `pipeline.run_step`, `AgentRun` collection |
| FR-19 | If the AI service is down, the report is still saved with AI status "Pending" and can be re-run by a reviewer | System | `analysisService.runAnalysis`, "Re-run AI". *After a failed attempt the status becomes "failed" so the reviewer sees why* |
| FR-20 | Admin can change a user's role between citizen and reviewer | Admin | `Users.jsx`, `PATCH /api/users/:id/role` |

## 3.5 Non-functional requirements

| ID | Area | Requirement |
|---|---|---|
| NFR-01 | Usability | Every page works on a 360 px wide phone screen. Main actions reachable within 2 taps from the home page |
| NFR-02 | Performance | Pages load in under 3 s once the API is awake. AI analysis returns in under 20 s on CPU (*measured: about 0.6 s per report on a laptop CPU once the models are loaded*) |
| NFR-03 | Security | Passwords hashed with bcrypt. Secrets only in environment variables. helmet and CORS limited to the client URL. Input validated on the API |
| NFR-04 | Privacy | Personal data in descriptions is masked before storage or display. Exact reporter identity is shown only to reviewers |
| NFR-05 | Reliability | Submission succeeds even when the AI service fails (FR-19) |
| NFR-06 | Explainability | Each AI result shows its confidence, and the priority shows each factor's contribution |
| NFR-07 | Cost | Free tiers only, except an optional one-month Hugging Face PRO of about $9 |
| NFR-08 | Maintainability | One repo, one README with setup steps, each agent in its own Python file with unit tests |
| NFR-09 | Accessibility | Form fields have labels, colour is never the only signal for status, images have alt text |

## 3.6 Issue status flow

Seven statuses, three of them final (Resolved, Rejected, Duplicate). Only these moves are allowed; any other returns HTTP 409 `INVALID_TRANSITION`.

| From | Allowed next |
|---|---|
| Submitted | Verified, Rejected, Duplicate |
| Verified | Assigned, Rejected |
| Assigned | In progress |
| In progress | Resolved |
| Resolved, Rejected, Duplicate | none (final) |

Rejected and Duplicate need a reviewer note. *Assigned needs a department; the AI's recommended department is pre-filled.*

*(Insert the status-flow figure from the Requirements doc here as Figure 3.1.)*

## 3.7 Feasibility

- **Technical:** every component is an established open-source tool (React, Express, MongoDB, FastAPI, CLIP, MiniLM, ChromaDB). The AI models run on a CPU, so no GPU is needed.
- **Economic:** all hosting uses free tiers: Render (website and API), MongoDB Atlas M0, Cloudinary, and a Hugging Face Space for the AI service.
- **Operational:** a citizen needs only a phone browser; a reviewer needs no AI knowledge, because every AI result shows its confidence and reasons.
- **Schedule:** see the *Revised Project Plan (25 Nov – 20 Dec 2026)* and the hours log (Appendix).

## 3.8 Hardware and software requirements

| | Development | Deployment |
|---|---|---|
| Hardware | Laptop, 8 GB RAM or more, Windows 11 | Hosted: Render free tier, Hugging Face Space CPU basic |
| Client | Node 24, React 19, Vite, MUI, Leaflet, Recharts | Any modern browser, 360 px and wider |
| API | Node 24, Express 5, Mongoose 9 | Render web service |
| AI service | Python 3.11, FastAPI, PyTorch 2.9 (CPU), transformers 4.57, ChromaDB 1.5, fpdf2 | Docker image on a Hugging Face Space |
| Database / storage | MongoDB Atlas M0, Cloudinary | same |
| Testing | pytest, node:test + supertest, Postman, Playwright, Rest Assured | run against the live URL |
