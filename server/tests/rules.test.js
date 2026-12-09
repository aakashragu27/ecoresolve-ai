import './setup.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STATUSES, STATUS_TRANSITIONS } from '../src/constants/enums.js';
import {
  canMove,
  parseQueueQuery,
  validateStatusChange,
} from '../src/controllers/incidentController.js';
import {
  agreement,
  buildTrendRows,
  median,
  weekStartIST,
} from '../src/controllers/analyticsController.js';
import {
  buildAiUpdate,
  buildAnalyzePayload,
  runLogToSteps,
} from '../src/services/analysisService.js';
import { distanceM } from '../src/utils/geo.js';

// ---------- Status flow (FR-09) ----------
test('status flow allows exactly the 7 moves in the Requirements doc', () => {
  const allowed = STATUSES.flatMap((from) => STATUSES.filter((to) => canMove(from, to)).map((to) => `${from}>${to}`));
  assert.deepEqual(allowed.sort(), [
    'assigned>in_progress',
    'in_progress>resolved',
    'submitted>duplicate',
    'submitted>rejected',
    'submitted>verified',
    'verified>assigned',
    'verified>rejected',
  ]);
});

test('resolved, rejected and duplicate are final', () => {
  for (const s of ['resolved', 'rejected', 'duplicate']) assert.deepEqual(STATUS_TRANSITIONS[s], []);
  assert.equal(canMove('resolved', 'assigned'), false);
  assert.equal(canMove('nonsense', 'verified'), false);
});

test('status change: rejected and duplicate need a note', () => {
  assert.ok(validateStatusChange({ to: 'rejected' }).errors.note);
  assert.ok(validateStatusChange({ to: 'duplicate', note: '   ' }).errors.note);
  assert.deepEqual(validateStatusChange({ to: 'rejected', note: 'Not an issue' }).errors, {});
});

test('status change: assigned needs a department, unknown status is rejected', () => {
  assert.ok(validateStatusChange({ to: 'assigned' }).errors.department);
  assert.deepEqual(validateStatusChange({ to: 'assigned', department: 'Solid Waste Management' }).errors, {});
  assert.ok(validateStatusChange({ to: 'closed' }).errors.to);
  assert.ok(validateStatusChange({ to: 'duplicate', note: 'x', duplicateOf: 'nope' }).errors.duplicateOf);
});

// ---------- Reviewer queue (FR-08) ----------
test('queue query: defaults sort by priority, page 1, 20 per page', () => {
  const q = parseQueueQuery({});
  assert.deepEqual(q.sort, { 'ai.priority.score': -1, createdAt: -1 });
  assert.equal(q.page, 1);
  assert.equal(q.limit, 20);
  assert.deepEqual(q.filter, {});
});

test('queue query: filters for status, category, band and Needs review', () => {
  const q = parseQueueQuery({ status: 'verified', category: 'smoke', band: 'High', needsReview: 'true', limit: '500' });
  assert.deepEqual(q.errors, {});
  assert.equal(q.filter.status, 'verified');
  assert.equal(q.filter['ai.priority.band'], 'High');
  assert.equal(q.filter['ai.needsReview'], true);
  assert.equal(q.filter.reviewerCategory, null); // corrected ones leave the Needs review list
  assert.equal(q.filter.$or.length, 2); // reviewer's category OR the AI's
  assert.equal(q.limit, 100);
});

test('queue query: unknown values are errors, not silently ignored', () => {
  const { errors } = parseQueueQuery({ status: 'x', category: 'y', band: 'Urgent', aiStatus: 'z' });
  assert.deepEqual(Object.keys(errors).sort(), ['aiStatus', 'band', 'category', 'status']);
});

// ---------- Geo ----------
test('distanceM: 0.001 degrees of latitude is about 111 m', () => {
  const d = distanceM({ lat: 13.0827, lng: 80.2707 }, { lat: 13.0837, lng: 80.2707 });
  assert.ok(Math.abs(d - 111.3) < 1, `got ${d}`);
  assert.equal(distanceM({ lat: 1, lng: 1 }, { lat: 1, lng: 1 }), 0);
});

// ---------- Node <-> AI contract ----------
const INCIDENT = {
  _id: '6741f0c2a1b2c3d4e5f60718',
  description: 'Plastic dumped near the school gate, call 9876543210',
  descriptionRaw: 'Plastic dumped near the school gate, call 9876543210',
  image: { url: 'https://res.cloudinary.com/x/image/upload/a.jpg' },
  location: { type: 'Point', coordinates: [80.2707, 13.0827] },
  sensitiveLocations: ['school'],
  affectedArea: 'medium',
  createdAt: new Date('2026-12-03T10:00:00Z'),
};

test('analyze payload follows the AI service contract', () => {
  const near = [
    { _id: 'b'.repeat(24), location: { coordinates: [80.2707, 13.0835] }, createdAt: new Date('2026-12-03T08:00:00Z'), ai: { embeddings: { image: [1], text: [2] } } },
    { _id: 'a'.repeat(24), location: { coordinates: [80.2707, 13.0828] }, createdAt: new Date('2026-12-02T08:00:00Z') },
  ];
  const p = buildAnalyzePayload(INCIDENT, near, 3);
  assert.deepEqual(p.location, { lat: 13.0827, lng: 80.2707 }); // [lng, lat] turned around
  assert.equal(p.reportedAt, '2026-12-03T10:00:00.000Z');
  assert.equal(p.reportsNearbyLast30d, 3);
  assert.equal(p.nearby[0].incidentId, 'a'.repeat(24)); // closest first
  assert.deepEqual(p.nearby[0].imageEmbedding, []);
  assert.deepEqual(p.nearby[1].imageEmbedding, [1]);
  assert.equal(p.reviewerCategory, null);
});

const RESULT = {
  intake: { valid: true, maskedDescription: 'Plastic dumped near the school gate, call [PHONE]', maskedCount: 1, errors: [] },
  vision: { category: 'plastic_waste', confidence: 0.71, needsReview: false, bestGuess: 'plastic_waste', scores: { plastic_waste: 0.71 } },
  duplicate: { isDuplicate: true, matchId: 'c'.repeat(24), imageSimilarity: 0.95, textSimilarity: 0.4, distanceM: 42 },
  priority: { score: 0.74, band: 'High', factors: [] },
  recommendation: { department: 'Solid Waste Management', precautions: [], actionSteps: [], sources: [] },
  embeddings: { image: [0.1], text: [0.2] },
  runLog: [{ agent: 'intake', ms: 1, ok: true, outputSummary: 'valid=True' }, { agent: 'duplicate', ms: 3, ok: true, outputSummary: 'x', notes: 'photo only' }],
};

test('AI update stores the masked description, results and duplicate link', () => {
  const { $set, $unset } = buildAiUpdate(RESULT, INCIDENT);
  assert.equal($set.description, 'Plastic dumped near the school gate, call [PHONE]');
  assert.equal($set['ai.status'], 'done');
  assert.equal($set['ai.priority'].band, 'High');
  assert.equal($set.duplicateOf, 'c'.repeat(24));
  assert.deepEqual($set['ai.embeddings'], { image: [0.1], text: [0.2] });
  assert.ok('ai.error' in $unset); // an old error is cleared
});

test('AI update never overwrites a reviewer-chosen duplicate, nor stores a missing priority', () => {
  const { $set, $unset } = buildAiUpdate({ ...RESULT, priority: null }, { ...INCIDENT, duplicateOf: 'd'.repeat(24) });
  assert.equal($set.duplicateOf, undefined);
  assert.equal($set['ai.priority'], undefined);
  assert.ok('ai.priority' in $unset);
});

test('AI update keeps the description when intake failed', () => {
  const { $set } = buildAiUpdate({ ...RESULT, intake: { valid: false, maskedDescription: null, maskedCount: 0 } }, INCIDENT);
  assert.equal($set.description, undefined);
});

test('runLog becomes AgentRun steps, notes included (FR-18)', () => {
  const steps = runLogToSteps(RESULT.runLog);
  assert.equal(steps.length, 2);
  assert.equal(steps[1].outputSummary, 'x · photo only');
  assert.equal(steps[0].ok, true);
});

// ---------- Analytics (FR-17) ----------
test('median of odd, even and empty lists', () => {
  assert.equal(median([5, 1, 3]), 3);
  assert.equal(median([4, 1, 3, 2]), 2.5);
  assert.equal(median([]), null);
});

test('agreement counts only reviewed incidents with a real AI category', () => {
  const rows = [
    { status: 'verified', aiCategory: 'smoke' },                              // agreed (kept)
    { status: 'assigned', aiCategory: 'smoke', reviewerCategory: 'smoke' },   // agreed
    { status: 'verified', aiCategory: 'smoke', reviewerCategory: 'sewage' },  // corrected
    { status: 'submitted', aiCategory: 'smoke' },                             // not reviewed yet
    { status: 'verified', aiCategory: 'uncertain', reviewerCategory: 'smoke' }, // AI had no answer
  ];
  assert.deepEqual(agreement(rows), { reviewed: 3, agreed: 2, percent: 66.7 });
  assert.equal(agreement([]).percent, null);
});

test('weeks start on Monday in IST', () => {
  assert.equal(weekStartIST(new Date('2026-12-07T10:00:00Z')), '2026-12-07'); // Monday
  assert.equal(weekStartIST(new Date('2026-12-06T20:00:00Z')), '2026-12-07'); // Mon 01:30 IST
  assert.equal(weekStartIST(new Date('2026-12-06T10:00:00Z')), '2026-11-30'); // Sunday
});

test('trend rows: one per week, zeros filled, oldest first', () => {
  const rows = buildTrendRows([{ week: '2026-12-07', category: 'smoke', count: 2 }], 3, new Date('2026-12-07T10:00:00Z'));
  assert.deepEqual(rows.map((r) => r.week), ['2026-11-23', '2026-11-30', '2026-12-07']);
  assert.equal(rows[2].smoke, 2);
  assert.equal(rows[0].smoke, 0);
});
