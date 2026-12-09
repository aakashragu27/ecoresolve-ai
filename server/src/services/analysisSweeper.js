// Safety net for the AI pipeline (FR-19). Every AI_SWEEP_MS (default 5 min)
// while the API is awake, it re-runs:
//   - reports whose analysis failed (e.g. the AI service was down), up to
//     AI_MAX_AUTO_RETRIES times each, for reports from the last 48 h
//   - reports stuck in "pending" for over 15 min: the API restarted (a Render
//     deploy or sleep) while their analysis was running
// One report at a time, at most SWEEP_BATCH per sweep, so a sleeping AI
// service is not flooded. A reviewer's "Re-run AI" still works as before.
import { Incident } from '../models/index.js';
import { runAnalysis } from './analysisService.js';
import * as aiClient from './aiClient.js';

const STUCK_PENDING_MS = 15 * 60_000; // longer than a run with all its retries usually takes
const RECENT_MS = 48 * 60 * 60_000;
const SWEEP_BATCH = 5;
const maxAutoRetries = () => Math.max(0, Number.parseInt(process.env.AI_MAX_AUTO_RETRIES, 10) || 3);

// Pure: the MongoDB filter for reports that need another run. Unit-tested.
export function sweepFilter(now = Date.now(), maxRetries = maxAutoRetries()) {
  return {
    status: { $nin: ['rejected', 'duplicate'] },
    createdAt: { $gte: new Date(now - RECENT_MS) },
    'ai.autoRetries': { $not: { $gte: maxRetries } }, // also matches reports without the field
    $or: [
      { 'ai.status': 'failed' },
      { 'ai.status': 'pending', updatedAt: { $lt: new Date(now - STUCK_PENDING_MS) } },
    ],
  };
}

let running = false;

export async function sweepOnce() {
  if (running) return 0;
  running = true;
  let count = 0;
  try {
    const due = await Incident.find(sweepFilter()).sort({ createdAt: 1 }).limit(SWEEP_BATCH).select('_id').lean();
    for (const { _id } of due) {
      // Claim it first; the $inc also stops endless retries
      await Incident.updateOne({ _id }, { $set: { 'ai.status': 'pending' }, $inc: { 'ai.autoRetries': 1 } });
      await runAnalysis(_id, 'auto-retry'); // never throws
      count += 1;
    }
    if (count) console.log(`Analysis sweeper re-ran ${count} report(s)`);
  } catch (err) {
    console.warn('Analysis sweeper failed:', err.message);
  } finally {
    running = false;
  }
  return count;
}

export function startAnalysisSweeper() {
  const every = Number(process.env.AI_SWEEP_MS) || 5 * 60_000;
  if (process.env.AI_SWEEP_MS === '0') return null; // switched off
  // When the API wakes, start the AI service too: the first report after
  // idle then finds it ready (Render and Cloud Run both sleep when idle)
  aiClient
    .wake()
    .then((h) => console.log(`AI service awake: models loaded = ${h?.modelsLoaded}`))
    .catch((err) => console.warn(`AI service did not answer the wake-up call: ${err.message}`));
  setTimeout(sweepOnce, 60_000).unref();
  return setInterval(sweepOnce, every).unref();
}
