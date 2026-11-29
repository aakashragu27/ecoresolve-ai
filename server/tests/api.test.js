import './setup.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import app from '../src/app.js';
import { signToken } from '../src/middleware/auth.js';

// Every request here is answered before any database call,
// so these tests run without Atlas.
const citizenToken = signToken({ _id: '6741f0c2a1b2c3d4e5f60718', role: 'citizen' });
const reviewerToken = signToken({ _id: '6741f0c2a1b2c3d4e5f60719', role: 'reviewer' });
const bearer = (token) => ['Authorization', `Bearer ${token}`];

test('GET /api/health returns { ok: true }', async () => {
  const res = await request(app).get('/api/health');
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { ok: true });
});

test('unknown route returns 404 in the error format', async () => {
  const res = await request(app).get('/api/nope');
  assert.equal(res.status, 404);
  assert.equal(res.body.error.code, 'NOT_FOUND');
});

test('JWT is valid for 7 days (FR-02)', () => {
  const { iat, exp } = jwt.decode(citizenToken);
  assert.equal(exp - iat, 7 * 24 * 60 * 60);
});

test('POST /api/auth/register with bad fields returns 400 with field details', async () => {
  const res = await request(app)
    .post('/api/auth/register')
    .send({ name: 'A', email: 'x', password: '1' });
  assert.equal(res.status, 400);
  assert.equal(res.body.error.code, 'VALIDATION_ERROR');
  assert.ok(res.body.error.details.email);
});

test('POST /api/auth/login without a password returns 400', async () => {
  const res = await request(app).post('/api/auth/login').send({ email: 'a@b.co' });
  assert.equal(res.status, 400);
});

test('GET /api/auth/me without a token returns 401', async () => {
  const res = await request(app).get('/api/auth/me');
  assert.equal(res.status, 401);
  assert.equal(res.body.error.code, 'UNAUTHORIZED');
});

test('a tampered token returns 401', async () => {
  const res = await request(app)
    .get('/api/incidents/mine')
    .set(...bearer(`${citizenToken}x`));
  assert.equal(res.status, 401);
});

test('POST /api/incidents without a token returns 401', async () => {
  const res = await request(app).post('/api/incidents');
  assert.equal(res.status, 401);
});

test('POST /api/incidents as a reviewer returns 403 (FR-03)', async () => {
  const res = await request(app).post('/api/incidents').set(...bearer(reviewerToken));
  assert.equal(res.status, 403);
  assert.equal(res.body.error.code, 'FORBIDDEN');
});

test('GET /api/incidents/mine as a reviewer returns 403', async () => {
  const res = await request(app).get('/api/incidents/mine').set(...bearer(reviewerToken));
  assert.equal(res.status, 403);
});

test('POST /api/incidents without a photo returns 400', async () => {
  const res = await request(app)
    .post('/api/incidents')
    .set(...bearer(citizenToken))
    .field('description', 'Plastic dumped near the school gate since Monday')
    .field('lat', '13.08')
    .field('lng', '80.27')
    .field('affectedArea', 'medium');
  assert.equal(res.status, 400);
  assert.ok(res.body.error.details.photo);
});

test('POST /api/incidents with a non-image file returns 400', async () => {
  const res = await request(app)
    .post('/api/incidents')
    .set(...bearer(citizenToken))
    .attach('photo', Buffer.from('hello'), { filename: 'notes.txt', contentType: 'text/plain' });
  assert.equal(res.status, 400);
  assert.equal(res.body.error.code, 'VALIDATION_ERROR');
});

test('POST /api/incidents with a photo over 5 MB returns 400', async () => {
  const big = Buffer.alloc(5 * 1024 * 1024 + 1);
  const res = await request(app)
    .post('/api/incidents')
    .set(...bearer(citizenToken))
    .attach('photo', big, { filename: 'big.jpg', contentType: 'image/jpeg' });
  assert.equal(res.status, 400);
  assert.match(res.body.error.message, /5 MB/);
});

test('GET /api/incidents/:id with an invalid id returns 404', async () => {
  const res = await request(app).get('/api/incidents/not-an-id').set(...bearer(citizenToken));
  assert.equal(res.status, 404);
});
