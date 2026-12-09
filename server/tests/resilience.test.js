import './setup.js';
import { afterEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { isRetryable } from '../src/services/aiClient.js';
import { analyzeWithRetry } from '../src/services/analysisService.js';
import { sweepFilter } from '../src/services/analysisSweeper.js';
import { formatPlace } from '../src/services/geocoder.js';

afterEach(() => mock.restoreAll());

test('isRetryable: cold-start errors are retried, bad requests are not', () => {
  assert.equal(isRetryable({ name: 'TimeoutError' }), true);
  assert.equal(isRetryable(Object.assign(new Error('AI service returned 503'), { status: 503 })), true);
  assert.equal(isRetryable(Object.assign(new Error('AI service returned 429'), { status: 429 })), true);
  assert.equal(isRetryable(Object.assign(new TypeError('fetch failed'))), true);
  assert.equal(isRetryable(Object.assign(new Error('AI service returned 422'), { status: 422 })), false);
  assert.equal(isRetryable(null), false);
});

test('analyzeWithRetry: a service that fails once (cold start) succeeds on the second try', async () => {
  let analyzeCalls = 0;
  const server = http.createServer((req, res) => {
    if (req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end('{"ok":true}');
    }
    req.resume();
    req.on('end', () => {
      analyzeCalls += 1;
      if (analyzeCalls === 1) {
        res.writeHead(503);
        return res.end('starting');
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end('{"done":true}');
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  process.env.AI_SERVICE_URL = `http://127.0.0.1:${server.address().port}`;
  try {
    const { result, tries } = await analyzeWithRetry({});
    assert.deepEqual(result, { done: true });
    assert.equal(tries, 2);
  } finally {
    server.close();
  }
});

test('analyzeWithRetry: a 4xx is not retried', async () => {
  let calls = 0;
  const server = http.createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      if (req.method === 'POST') calls += 1;
      res.writeHead(req.method === 'GET' ? 200 : 422);
      res.end('{}');
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  process.env.AI_SERVICE_URL = `http://127.0.0.1:${server.address().port}`;
  try {
    await assert.rejects(analyzeWithRetry({}), (err) => err.tries === 1 && /422/.test(err.message));
    assert.equal(calls, 1);
  } finally {
    server.close();
  }
});

test('sweepFilter: failed or stuck-pending reports from the last 48 h, under the retry cap', () => {
  const now = Date.parse('2026-12-09T12:00:00Z');
  const f = sweepFilter(now, 3);
  assert.deepEqual(f['ai.autoRetries'], { $not: { $gte: 3 } });
  assert.equal(f.createdAt.$gte.toISOString(), '2026-12-07T12:00:00.000Z');
  assert.equal(f.$or[0]['ai.status'], 'failed');
  assert.equal(f.$or[1]['ai.status'], 'pending');
  assert.equal(f.$or[1].updatedAt.$lt.toISOString(), '2026-12-09T11:45:00.000Z');
  assert.deepEqual(f.status, { $nin: ['rejected', 'duplicate'] });
});

test('formatPlace: a short readable name from OpenStreetMap address parts', () => {
  const place = formatPlace({
    display_name: 'Nethaji Nagar, Rathinapuri, Ward 44, Coimbatore, Tamil Nadu, 641027, India',
    address: {
      road: 'Nethaji Nagar Road', neighbourhood: 'Nethaji Nagar', suburb: 'Rathinapuri',
      city: 'Coimbatore', state: 'Tamil Nadu', postcode: '641027', country: 'India',
    },
  });
  assert.equal(place.name, 'Nethaji Nagar Road, Nethaji Nagar, Rathinapuri, Coimbatore, Tamil Nadu 641027');
  assert.match(place.fullAddress, /^Nethaji Nagar, Rathinapuri/);
  assert.equal(place.source, 'openstreetmap');
  assert.equal(formatPlace(null), null);
  assert.equal(formatPlace({ display_name: 'Somewhere', address: {} }).name, 'Somewhere');
});
