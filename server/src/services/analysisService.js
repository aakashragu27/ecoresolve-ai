// Runs the AI pipeline for one incident and stores the results (FR-10 to FR-14,
// FR-18, FR-19). Called in the background after POST /api/incidents has already
// answered the citizen, and by a reviewer's "Re-run AI".
//
// The Python service has no database, so this file gathers what it needs:
// the incident, earlier reports within 100 m and 72 h (with their stored
// embeddings) and the number of reports within 200 m in 30 days.
import mongoose from 'mongoose';
import { AgentRun, Incident } from '../models/index.js';
import { distanceM, metresToRadians } from '../utils/geo.js';
import * as aiClient from './aiClient.js';

export const NEARBY_RADIUS_M = 100;
export const NEARBY_HOURS = 72;
export const RECURRENCE_RADIUS_M = 200;
export const RECURRENCE_DAYS = 30;
const HOUR_MS = 60 * 60 * 1000;
const MAX_NEARBY = 20;

// Retries for errors a sleeping AI service causes (see aiClient.js). Between
// tries the incident stays "pending", so the citizen keeps seeing "AI is
// analysing" instead of a failure. Attempt n waits n x AI_RETRY_DELAY_MS first.
const attempts = () => Math.max(1, Number.parseInt(process.env.AI_ATTEMPTS, 10) || 3);
const retryDelayMs = () => {
  const v = Number(process.env.AI_RETRY_DELAY_MS);
  return Number.isFinite(v) && v >= 0 ? v : 20_000;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Calls /analyze, waking the service first and retrying cold-start errors.
// Returns { result, tries }; throws the last error (with .tries) when all fail.
export async function analyzeWithRetry(payload) {
  const max = attempts();
  for (let tryNo = 1; ; tryNo += 1) {
    try {
      // /health waits out a cold start with its own long timeout, so the
      // /analyze timeout only has to cover the analysis itself
      await aiClient.wake().catch(() => {});
      return { result: await aiClient.analyze(payload), tries: tryNo };
    } catch (err) {
      err.tries = tryNo;
      if (tryNo >= max || !aiClient.isRetryable(err)) throw err;
      console.warn(`AI analysis try ${tryNo}/${max} failed (${err.message}); retrying`);
      await sleep(retryDelayMs() * tryNo);
    }
  }
}

const toPoint = (incident) => {
  const [lng, lat] = incident.location.coordinates;
  return { lat, lng };
};

// Pure: the /analyze request body. Unit-tested in tests/analysis.test.js
export function buildAnalyzePayload(incident, nearbyDocs = [], reportsNearbyLast30d = 0) {
  const here = toPoint(incident);
  const nearby = nearbyDocs
    .map((n) => ({
      incidentId: String(n._id),
      distanceM: Math.round(distanceM(here, toPoint(n)) * 10) / 10,
      reportedAt: new Date(n.createdAt).toISOString(),
      imageEmbedding: n.ai?.embeddings?.image || [],
      textEmbedding: n.ai?.embeddings?.text || [],
    }))
    .sort((a, b) => a.distanceM - b.distanceM);

  return {
    incidentId: String(incident._id),
    // The original text: agent 1 does the masking
    description: incident.descriptionRaw || incident.description,
    imageUrl: incident.image.url,
    location: here,
    sensitiveLocations: incident.sensitiveLocations || [],
    affectedArea: incident.affectedArea,
    reportedAt: new Date(incident.createdAt).toISOString(),
    nearby,
    reportsNearbyLast30d,
    reviewerCategory: incident.reviewerCategory || null,
  };
}

// Pure: the MongoDB $set for a successful analysis
export function buildAiUpdate(result, incident) {
  const { intake, vision, duplicate, priority, recommendation, embeddings } = result;
  const matchId =
    duplicate?.matchId && mongoose.isValidObjectId(duplicate.matchId) ? duplicate.matchId : null;

  const set = {
    'ai.status': 'done',
    'ai.category': vision.category,
    'ai.confidence': vision.confidence,
    'ai.needsReview': vision.needsReview,
    'ai.bestGuess': vision.bestGuess || undefined,
    'ai.scores': vision.scores,
    'ai.intake': { valid: intake.valid, maskedCount: intake.maskedCount, errors: intake.errors || [] },
    'ai.duplicate': duplicate ? { ...duplicate, matchId } : undefined,
    'ai.priority': priority || undefined,
    'ai.recommendation': recommendation || undefined,
    'ai.embeddings': { image: embeddings?.image || [], text: embeddings?.text || [] },
    'ai.error': vision.error ? `Vision: ${vision.error}` : undefined,
    'ai.analyzedAt': new Date(),
  };
  // NFR-04: from now on the stored and shown description is the masked one
  if (intake.maskedDescription) set.description = intake.maskedDescription;
  // Agent 3 links the original; a reviewer's own choice is never overwritten
  if (duplicate?.isDuplicate && matchId && !incident.duplicateOf) set.duplicateOf = matchId;

  const unset = Object.fromEntries(
    Object.entries(set).filter(([, v]) => v === undefined).map(([k]) => [k, '']),
  );
  for (const k of Object.keys(unset)) delete set[k];
  return { $set: set, ...(Object.keys(unset).length && { $unset: unset }) };
}

// Pure: the AgentRun steps from the service's runLog (FR-18)
export function runLogToSteps(runLog = []) {
  return runLog.map((s) => ({
    agent: s.agent,
    ok: Boolean(s.ok),
    ms: s.ms,
    error: s.error,
    outputSummary: [s.outputSummary, s.notes].filter(Boolean).join(' · ') || undefined,
  }));
}

async function findNearby(incident) {
  const here = incident.location.coordinates;
  const created = new Date(incident.createdAt);
  const [docs, count] = await Promise.all([
    Incident.find({
      _id: { $ne: incident._id },
      location: { $geoWithin: { $centerSphere: [here, metresToRadians(NEARBY_RADIUS_M)] } },
      createdAt: { $gte: new Date(created - NEARBY_HOURS * HOUR_MS), $lte: created },
      status: { $ne: 'rejected' },
    })
      .select('location createdAt +ai.embeddings')
      .limit(MAX_NEARBY)
      .lean(),
    Incident.countDocuments({
      _id: { $ne: incident._id },
      location: { $geoWithin: { $centerSphere: [here, metresToRadians(RECURRENCE_RADIUS_M)] } },
      createdAt: { $gte: new Date(created - RECURRENCE_DAYS * 24 * HOUR_MS), $lte: created },
    }),
  ]);
  return { docs, count };
}

// Never throws: every failure ends as ai.status = "failed" plus an AgentRun (FR-19)
export async function runAnalysis(incidentId, trigger = 'submit') {
  const started = Date.now();
  let incident;
  try {
    incident = await Incident.findById(incidentId).select('+descriptionRaw').lean();
    if (!incident) return;
    const { docs, count } = await findNearby(incident);
    const { result, tries } = await analyzeWithRetry(buildAnalyzePayload(incident, docs, count));
    if (tries > 1) console.log(`AI analysis for ${incidentId} succeeded on try ${tries}`);

    await Incident.updateOne({ _id: incident._id }, buildAiUpdate(result, incident));
    const steps = runLogToSteps(result.runLog);
    await AgentRun.create({
      incidentId: incident._id,
      trigger,
      ok: steps.length > 0 && steps.every((s) => s.ok),
      steps,
      totalMs: Date.now() - started,
    });
  } catch (err) {
    const base =
      err.name === 'TimeoutError'
        ? `AI service did not answer within ${Math.round(aiClient.aiTimeoutMs() / 1000)} s`
        : err.message || String(err);
    const message = err.tries > 1 ? `${base} (after ${err.tries} tries)` : base;
    console.warn(`AI analysis failed for ${incidentId}: ${message}`);
    try {
      await Incident.updateOne(
        { _id: incidentId },
        { $set: { 'ai.status': 'failed', 'ai.error': message.slice(0, 300) } },
      );
      await AgentRun.create({
        incidentId,
        trigger,
        ok: false,
        steps: [{ agent: 'ai-service', ok: false, ms: Date.now() - started, error: message.slice(0, 300) }],
        totalMs: Date.now() - started,
      });
    } catch (logErr) {
      console.error('Could not record the failed analysis:', logErr.message);
    }
  }
}
