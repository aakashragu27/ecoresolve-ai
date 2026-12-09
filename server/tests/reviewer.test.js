import './setup.js';
import { afterEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../src/app.js';
import { signToken } from '../src/middleware/auth.js';
import { Incident, StatusHistory, User } from '../src/models/index.js';

// No database: the few reads these routes make are replaced with mocks.
const ids = { citizen: '6741f0c2a1b2c3d4e5f60718', reviewer: '6741f0c2a1b2c3d4e5f60719', admin: '6741f0c2a1b2c3d4e5f6071a' };
const tokens = Object.fromEntries(Object.entries(ids).map(([role, _id]) => [role, signToken({ _id, role })]));
const bearer = (role) => ['Authorization', `Bearer ${tokens[role]}`];
const INCIDENT_ID = '6741f0c2a1b2c3d4e5f60720';

// requireRole re-reads the role of reviewers and admins from the database
function dbRole(role) {
  mock.method(User, 'findById', () => ({ select: () => ({ lean: async () => (role ? { role } : null) }) }));
}
afterEach(() => mock.restoreAll());

// ---------- FR-03: role checks on the new routes ----------
for (const [method, path] of [
  ['get', '/api/incidents'],
  ['patch', `/api/incidents/${INCIDENT_ID}/status`],
  ['patch', `/api/incidents/${INCIDENT_ID}/category`],
  ['post', `/api/incidents/${INCIDENT_ID}/analyze`],
  ['get', '/api/analytics/summary'],
  ['get', '/api/analytics/trend'],
  ['get', '/api/analytics/hotspots'],
]) {
  test(`${method.toUpperCase()} ${path}: 401 without a token, 403 for a citizen`, async () => {
    assert.equal((await request(app)[method](path)).status, 401);
    const res = await request(app)[method](path).set(...bearer('citizen'));
    assert.equal(res.status, 403);
    assert.equal(res.body.error.code, 'FORBIDDEN');
  });
}

test('users API is admin only: a reviewer gets 403 (FR-20)', async () => {
  assert.equal((await request(app).get('/api/users').set(...bearer('reviewer'))).status, 403);
  assert.equal((await request(app).patch(`/api/users/${ids.citizen}/role`).set(...bearer('reviewer'))).status, 403);
});

test('a reviewer demoted by an admin loses access at once, not after 7 days', async () => {
  dbRole('citizen');
  const res = await request(app).get('/api/incidents').set(...bearer('reviewer'));
  assert.equal(res.status, 403);
  assert.match(res.body.error.message, /role has changed/);
});

test('a deleted reviewer account gets 401', async () => {
  dbRole(null);
  assert.equal((await request(app).get('/api/incidents').set(...bearer('reviewer'))).status, 401);
});

// ---------- FR-08 / FR-09 / FR-16 validation (before any incident read) ----------
test('GET /api/incidents with an unknown filter returns 400', async () => {
  dbRole('reviewer');
  const res = await request(app).get('/api/incidents?band=Urgent').set(...bearer('reviewer'));
  assert.equal(res.status, 400);
  assert.ok(res.body.error.details.band);
});

test('PATCH status to rejected without a note returns 400 (FR-09)', async () => {
  dbRole('reviewer');
  const res = await request(app)
    .patch(`/api/incidents/${INCIDENT_ID}/status`)
    .set(...bearer('reviewer'))
    .send({ to: 'rejected' });
  assert.equal(res.status, 400);
  assert.ok(res.body.error.details.note);
});

test('PATCH status with a move outside the flow returns 409 INVALID_TRANSITION', async () => {
  dbRole('reviewer');
  mock.method(Incident, 'findById', () => ({ select: () => ({ lean: async () => ({ _id: INCIDENT_ID, status: 'resolved' }) }) }));
  const res = await request(app)
    .patch(`/api/incidents/${INCIDENT_ID}/status`)
    .set(...bearer('reviewer'))
    .send({ to: 'assigned', department: 'Solid Waste Management' });
  assert.equal(res.status, 409);
  assert.deepEqual(res.body, { error: { code: 'INVALID_TRANSITION', message: 'Cannot move from resolved to assigned' } });
});

test('PATCH status on a missing incident returns 404', async () => {
  dbRole('reviewer');
  mock.method(Incident, 'findById', () => ({ select: () => ({ lean: async () => null }) }));
  const res = await request(app)
    .patch(`/api/incidents/${INCIDENT_ID}/status`)
    .set(...bearer('reviewer'))
    .send({ to: 'verified' });
  assert.equal(res.status, 404);
});

test('PATCH category to "uncertain" or nonsense returns 400 (FR-16)', async () => {
  dbRole('reviewer');
  for (const category of ['uncertain', 'lava', undefined]) {
    const res = await request(app)
      .patch(`/api/incidents/${INCIDENT_ID}/category`)
      .set(...bearer('reviewer'))
      .send({ category });
    assert.equal(res.status, 400);
  }
});

test('re-run is refused with 409 while an analysis is still running', async () => {
  dbRole('reviewer');
  mock.method(Incident, 'findById', () => ({
    select: () => ({ lean: async () => ({ _id: INCIDENT_ID, ai: { status: 'pending' }, updatedAt: new Date() }) }),
  }));
  const res = await request(app).post(`/api/incidents/${INCIDENT_ID}/analyze`).set(...bearer('reviewer'));
  assert.equal(res.status, 409);
  assert.equal(res.body.error.code, 'ANALYSIS_RUNNING');
});

test('analytics trend rejects weeks outside 1-26', async () => {
  dbRole('reviewer');
  assert.equal((await request(app).get('/api/analytics/trend?weeks=99').set(...bearer('reviewer'))).status, 400);
});

// ---------- FR-20 ----------
test('admin: role must be citizen or reviewer', async () => {
  dbRole('admin');
  const res = await request(app).patch(`/api/users/${ids.citizen}/role`).set(...bearer('admin')).send({ role: 'admin' });
  assert.equal(res.status, 400);
});

test('admin cannot change their own role', async () => {
  dbRole('admin');
  const res = await request(app).patch(`/api/users/${ids.admin}/role`).set(...bearer('admin')).send({ role: 'citizen' });
  assert.equal(res.status, 403);
});

// ---------- FR-15: PDF route ----------
function mockIncidentRead(reporterId) {
  const incident = { _id: INCIDENT_ID, reporterId, description: 'x', ai: { status: 'done', error: 'secret' } };
  const query = { select: () => query, populate: () => query, lean: async () => incident };
  mock.method(Incident, 'findById', () => query);
  mock.method(StatusHistory, 'find', () => ({ sort: () => ({ populate: () => ({ lean: async () => [] }) }) }));
}

test("GET report.pdf: a citizen cannot download another citizen's report (403)", async () => {
  mockIncidentRead('6741f0c2a1b2c3d4e5f60799');
  const res = await request(app).get(`/api/incidents/${INCIDENT_ID}/report.pdf`).set(...bearer('citizen'));
  assert.equal(res.status, 403);
});

test('GET report.pdf: owner gets 502 AI_UNAVAILABLE when the AI service is down', async () => {
  mockIncidentRead(ids.citizen);
  process.env.AI_SERVICE_URL = 'http://127.0.0.1:9';
  const res = await request(app).get(`/api/incidents/${INCIDENT_ID}/report.pdf`).set(...bearer('citizen'));
  assert.equal(res.status, 502);
  assert.equal(res.body.error.code, 'AI_UNAVAILABLE');
});
