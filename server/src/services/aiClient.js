// Talks to the Python AI service. The website never calls it directly.
//
// The AI service runs on Cloud Run with min-instances 0: after ~15 min idle it
// sleeps, and the next request waits for a cold start (start the container,
// import torch, load CLIP + MiniLM). That took longer than the old 60 s
// timeout, so the first report after idle failed (A7 check, 9 Dec 2026).
// Now: wake() waits for /health with its own long timeout, the timeouts are
// longer and configurable, and callers retry errors that a cold start causes.
const num = (v, fallback) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : fallback);

export const aiTimeoutMs = () => num(process.env.AI_TIMEOUT_MS, 120_000); // one /analyze call
export const pdfTimeoutMs = () => num(process.env.AI_PDF_TIMEOUT_MS, 120_000); // one /report/pdf call
export const wakeTimeoutMs = () => num(process.env.AI_WAKE_TIMEOUT_MS, 240_000); // cold starts measured 77-141 s on 9 Dec

const baseUrl = () => (process.env.AI_SERVICE_URL || 'http://localhost:8000').replace(/\/+$/, '');

async function post(path, payload, timeoutMs) {
  const res = await fetch(`${baseUrl()}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    const err = new Error(`AI service returned ${res.status}${text ? `: ${text.slice(0, 200)}` : ''}`);
    err.status = res.status;
    throw err;
  }
  return res;
}

// Pure: is this error worth another try? Timeouts, refused/reset connections and
// 429/5xx are what a sleeping or starting service gives. A 4xx (bad request) is not.
export function isRetryable(err) {
  if (!err) return false;
  if (err.name === 'TimeoutError' || err.name === 'AbortError') return true;
  if (err.status) return err.status === 429 || err.status >= 500;
  return err.name === 'TypeError' || /fetch failed|ECONNREFUSED|ECONNRESET|socket|network/i.test(err.message || '');
}

// Agents 1-5. Returns the /analyze response (see Requirements doc, AI service contract)
export async function analyze(payload) {
  return (await post('/analyze', payload, aiTimeoutMs())).json();
}

// Agent 6. Returns the PDF as a Buffer
export async function reportPdf(payload) {
  const res = await post('/report/pdf', payload, pdfTimeoutMs());
  return Buffer.from(await res.arrayBuffer());
}

export async function aiHealth(timeoutMs = 10_000) {
  const res = await fetch(`${baseUrl()}/health`, { signal: AbortSignal.timeout(timeoutMs) });
  return res.json();
}

// Waits until the AI service answers /health (starts it if it was asleep).
// Returns the health JSON, or throws after wakeTimeoutMs().
export const wake = () => aiHealth(wakeTimeoutMs());
