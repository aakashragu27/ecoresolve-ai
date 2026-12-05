# Hours log

Planned hours come from the *Revised Project Plan (25 Nov – 20 Dec 2026)*: 1 h per weekday, 4 h per weekend day, 8 h on the leave days (Thu 3 and Fri 4 Dec), Sat 12 Dec off. **Actual h** is filled in by me at the end of each day. Notes link the work to commits or documents, as evidence for the reviews and the report appendix.

**Status:** Done = meets the Definition of Done (merged, tested, explainable, learning-log line). Carried over = started but not done. Open = not started.

## Phase A · Wed 25 – Sun 29 Nov · Live skeleton and citizen submission (11 h planned)

| Date | Plan task | Planned h | Actual h | Status | Notes / evidence |
|---|---|---|---|---|---|
| Wed 25 Nov | Vite + MUI app, 10 routes as empty pages, shared Layout | 1 |1 | Done | PR #4 |
| Thu 26 Nov | Mongoose models: User, Incident, StatusHistory, AgentRun, KnowledgeEntry | 1 |1 | Done | PR #4, `server/src/models/` |
| Fri 27 Nov | Register and login API (bcrypt, JWT 7 days, roles) | 1 |1 | Done | PR #4 |
| Sat 28 Nov | Render deploy; Login/Register pages, auth context, protected routes; create-incident API with Cloudinary; phone smoke test | 4 | 4 | Done | PR #4 |
| Sun 29 Nov | Report Issue form + Leaflet pin; My Reports + incident detail; **Review 3**; chapter 1 draft | 4 | 4 | Done | PR #4, `docs/report/chapter-1-introduction.md` |
| | **Phase A total** | **11** | 11 | | |

## Phase B · Mon 30 Nov – Sun 6 Dec · Reviewer flow, all 7 agents, code freeze (27 h planned)

| Date | Plan task | Planned h | Actual h | Status | Notes / evidence |
|---|---|---|---|---|---|
| Mon 30 Nov | Intake agent + pytest for the masking rules | 1 | 1 | Done | `c8f1e2b`; 36 tests; PR #5 |
| Tue 1 Dec | Vision agent, CLIP zero-shot; test on own photos | 1 | 1 | Done | `27e4d46`; own-photo test done on 5 Dec (`b6d35ff`); PR #5 |
| Wed 2 Dec | Tune category prompts and the 0.45 threshold; low confidence → Needs review | 1 | 3 | Done | `ec61302`; tuning on own photos done on 5 Dec (`6276f7d`); issues log #5, #6; PR #5 |
| Thu 3 Dec · leave | Reviewer dashboard + filters + status changes, seed (10 incidents); Duplicate agent; Priority agent; pipeline + AgentRun + `/analyze` on submit + results on incident page | 8 | | | |
| Fri 4 Dec · leave | AI hosting + deploy; 30–40 KB entries; ChromaDB + Recommendation agent; Report agent PDF; analytics API; reviewer category correction; full redeploy + end-to-end check | 8 | | | |
| Sat 5 Dec | Analytics dashboard (stat cards, Recharts, Leaflet hotspots); seed to 60–100; full redeploy | 4 | | | |
| Sun 6 Dec | **Review 4**; bug fixes; code freeze, tag `v1.0-freeze`; chapter 2 draft; chapter 3 assembled | 4 | | | |
| | **Phase B total** | **27** | | | |

### Carried-over work for Mon 30 – Wed 2 (inside those days' planned hours, done later)

| Date | Work | Planned h | Actual h | Notes / evidence |
|---|---|---|---|---|
| Thu 3 Dec | Code review + self-check, learning-log lines 18–21 rewritten, commits, push (guide items 1–3) | – | | `cdfce5b` … `45fb190` |
| Sat 5 Dec | Own-photo evaluation, Run 1: 25 photos, 19/25 (76%) (guide item 4) | – | | `b6d35ff`, `docs/report/vision-evaluation-notes.md` |
| Sat 5 Dec | Prompt tuning on own photos, Run 2: 23/25 (92%), threshold 0.45 kept (guide item 5) | – | | `6276f7d`, issues log #6 |

## Phase C · Mon 7 – Sun 13 Dec · Testing and evaluation (9 h planned, Sat 12 off)

| Date | Plan task | Planned h | Actual h | Status | Notes / evidence |
|---|---|---|---|---|---|
| Mon 7 Dec | Playwright e2e: sign-in, submit report, reviewer status change, PDF download, dashboard loads | 1 | | | |
| Tue 8 Dec | Rest Assured API suite (~12 tests: auth, CRUD, 401/403, validation) | 1 | | | |
| Wed 9 Dec | pytest unit tests for masking, distance and the priority formula | 1 | | | Masking already covered (36 tests) |
| Thu 10 Dec | Vision evaluation on ~100 labelled photos; Duplicate agent on 20 built pairs | 1 | | | `scripts/evaluate_vision.py` ready |
| Fri 11 Dec | Chapter 6 draft (test cases and results) | 1 | | | |
| Sat 12 Dec | *Unavailable* | 0 | – | – | |
| Sun 13 Dec | Chapter 4 diagrams; chapter 5 with code excerpts + screenshots; **Review 5**; hours log | 4 | | | |
| | **Phase C total** | **9** | | | |

## Phase D · Mon 14 – Sun 20 Dec · Report completion and submission (13 h planned)

| Date | Plan task | Planned h | Actual h | Status | Notes / evidence |
|---|---|---|---|---|---|
| Mon 14 Dec | Apply Review 5 comments (fixes only) | 1 | | | |
| Tue 15 Dec | Chapter 7, conclusion and future scope | 1 | | | |
| Wed 16 Dec | Abstract, certificate, contents, list of figures, references | 1 | | | |
| Thu 17 Dec | User-manual appendix | 1 | | | |
| Fri 18 Dec | Re-run Playwright, Rest Assured and pytest on the live URL; refresh screenshots | 1 | | | |
| Sat 19 Dec | Format to the MCA template, proofread; demo rehearsal + 3-min backup video; buffer | 4 | | | |
| Sun 20 Dec | **Review 6**; submit report + live URL + repo link, tag `v1.0-submission`; viva prep; buffer | 4 | | | |
| | **Phase D total** | **13** | | | |

## Summary

| Phase | Planned h | Actual h |
|---|---|---|
| A · 25–29 Nov | 11 | |
| B · 30 Nov – 6 Dec | 27 | |
| C · 7–13 Dec | 9 | |
| D · 14–20 Dec | 13 | |
| **Total** | **60** | |
