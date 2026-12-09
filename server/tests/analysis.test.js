import './setup.js';
import { afterEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { AgentRun, Incident } from '../src/models/index.js';
import { runAnalysis } from '../src/services/analysisService.js';

// runAnalysis with the database calls mocked and a fake AI service on a local port.
const INCIDENT = {
  _id: '6741f0c2a1b2c3d4e5f60718',
  description: 'Garbage burning near the school, call 9876543210',
  descriptionRaw: 'Garbage burning near the school, call 9876543210',
  image: { url: 'https://example.com/a.jpg' },
  location: { type: 'Point', coordinates: [80.27, 13.08] },
  sensitiveLocations: ['school'],
  affectedArea: 'medium',
  createdAt: new Date('2026-12-03T10:00:00Z'),
};

function mockDb() {
  const calls = { updates: [], runs: [] };
  mock.method(Incident, 'findById', () => ({ select: () => ({ lean: async () => INCIDENT }) }));
  mock.method(Incident, 'find', () => ({ select: () => ({ limit: () => ({ lean: async () => [] }) }) }));
  mock.method(Incident, 'countDocuments', async () => 2);
  mock.method(Incident, 'updateOne', async (filter, update) => calls.updates.push(update));
  mock.method(AgentRun, 'create', async (doc) => calls.runs.push(doc));
  return calls;
}

function fakeAi(handler) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => handler(req, res, body ? JSON.parse(body) : null));
    });
    server.listen(0, '127.0.0.1', () => {
      process.env.AI_SERVICE_URL = `http://127.0.0.1:${server.address().port}`;
      resolve(server);
    });
  });
}

afterEach(() => mock.restoreAll());

test('success: results and an AgentRun are saved; the AI gets the raw text and the 30-day count', async () => {
  const calls = mockDb();
  let received;
  const server = await fakeAi((req, res, body) => {
    received = body;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      intake: { valid: true, maskedDescription: 'Garbage burning near the school, call [PHONE]', maskedCount: 1 },
      vision: { category: 'smoke', confidence: 0.8, needsReview: false, bestGuess: 'smoke', scores: {} },
      duplicate: { isDuplicate: false, matchId: null },
      priority: { score: 0.79, band: 'High', factors: [] },
      recommendation: { department: 'Solid Waste Management', precautions: [], actionSteps: [], sources: [] },
      embeddings: { image: [0.1], text: [0.2] },
      runLog: [{ agent: 'intake', ms: 1, ok: true }, { agent: 'vision', ms: 900, ok: true }],
    }));
  });
  try {
    await runAnalysis(INCIDENT._id, 'submit');
  } finally {
    server.close();
  }
  assert.equal(received.description, INCIDENT.descriptionRaw);
  assert.equal(received.reportsNearbyLast30d, 2);
  assert.equal(calls.updates[0].$set['ai.status'], 'done');
  assert.equal(calls.updates[0].$set.description, 'Garbage burning near the school, call [PHONE]');
  assert.equal(calls.runs[0].ok, true);
  assert.equal(calls.runs[0].trigger, 'submit');
  assert.equal(calls.runs[0].steps.length, 2);
});

test('FR-19: AI service down -> ai.status "failed" and a failed AgentRun, no exception', async () => {
  const calls = mockDb();
  process.env.AI_SERVICE_URL = 'http://127.0.0.1:9'; // nothing listens here
  await runAnalysis(INCIDENT._id, 'rerun');
  assert.equal(calls.updates[0].$set['ai.status'], 'failed');
  assert.ok(calls.updates[0].$set['ai.error']);
  assert.equal(calls.runs[0].ok, false);
  assert.equal(calls.runs[0].trigger, 'rerun');
  assert.equal(calls.runs[0].steps[0].agent, 'ai-service');
});

test('FR-19: an AI error response is also stored as failed', async () => {
  const calls = mockDb();
  const server = await fakeAi((req, res) => {
    res.writeHead(500);
    res.end('boom');
  });
  try {
    await runAnalysis(INCIDENT._id, 'submit');
  } finally {
    server.close();
  }
  assert.equal(calls.updates[0].$set['ai.status'], 'failed');
  assert.match(calls.updates[0].$set['ai.error'], /500/);
});
