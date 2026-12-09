// Talks to the Python AI service. The website never calls it directly.
const AI_TIMEOUT_MS = 60_000; // the 60-second timeout from "Order of work"
const PDF_TIMEOUT_MS = 60_000; // a sleeping Space needs time to wake up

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
    throw new Error(`AI service returned ${res.status}${text ? `: ${text.slice(0, 200)}` : ''}`);
  }
  return res;
}

// Agents 1-5. Returns the /analyze response (see Requirements doc, AI service contract)
export async function analyze(payload) {
  return (await post('/analyze', payload, AI_TIMEOUT_MS)).json();
}

// Agent 6. Returns the PDF as a Buffer
export async function reportPdf(payload) {
  const res = await post('/report/pdf', payload, PDF_TIMEOUT_MS);
  return Buffer.from(await res.arrayBuffer());
}

export async function aiHealth() {
  const res = await fetch(`${baseUrl()}/health`, { signal: AbortSignal.timeout(10_000) });
  return res.json();
}
