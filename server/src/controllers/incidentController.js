import mongoose from 'mongoose';
import { Incident, StatusHistory } from '../models/index.js';
import {
  AFFECTED_AREAS,
  AI_STATUSES,
  CATEGORIES,
  NOTE_REQUIRED,
  PRIORITY_BANDS,
  REVIEWER_CATEGORIES,
  SENSITIVE_LOCATIONS,
  STATUSES,
  STATUS_TRANSITIONS,
} from '../constants/enums.js';
import { deleteIncidentPhoto, uploadIncidentPhoto } from '../services/cloudinary.js';
import { runAnalysis } from '../services/analysisService.js';
import * as aiClient from '../services/aiClient.js';
import { reverseGeocode } from '../services/geocoder.js';
import HttpError from '../utils/httpError.js';

const REVIEWER_ROLES = ['reviewer', 'admin'];
const isReviewerRole = (role) => REVIEWER_ROLES.includes(role);
// A re-run is refused while a run started less than this long ago may still be going
// (a run now waits out a cold start and retries, so it can take a few minutes)
const RERUN_LOCK_MS = 5 * 60_000;

// Multipart forms send arrays either as repeated fields or as one JSON string
function toArray(raw) {
  if (raw === undefined || raw === '') return [];
  if (Array.isArray(raw)) return raw;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [raw];
  } catch {
    return String(raw).split(',').map((s) => s.trim()).filter(Boolean);
  }
}

function assertObjectId(id) {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(404, 'NOT_FOUND', 'Incident not found');
}

// Adds a readable place name to an incident that has none yet and saves it.
// Used after a submit and when an older report is opened. Never throws.
export async function ensurePlace(incident) {
  if (incident?.place?.name) return incident.place;
  const [lng, lat] = incident?.location?.coordinates || [];
  const place = await reverseGeocode(lat, lng);
  if (place) {
    await Incident.updateOne({ _id: incident._id }, { $set: { place } }).catch((err) =>
      console.warn(`Could not save the place name for ${incident._id}: ${err.message}`),
    );
  }
  return place;
}

// FR-04 rules. Pure function: unit-tested in tests/validation.test.js
export function validateIncidentInput(body = {}, file) {
  const errors = {};
  const description = typeof body.description === 'string' ? body.description.trim() : '';
  const lat = Number(body.lat);
  const lng = Number(body.lng);
  const sensitiveLocations = [...new Set(toArray(body.sensitiveLocations))];
  const address = typeof body.address === 'string' ? body.address.trim() : '';

  if (!file) errors.photo = 'Add one photo (JPG or PNG, max 5 MB)';
  if (description.length < 20 || description.length > 1000) {
    errors.description = 'Description must be 20 to 1000 characters';
  }
  if (body.lat === undefined || body.lat === '' || !Number.isFinite(lat) || lat < -90 || lat > 90) {
    errors.lat = 'Pick a location on the map';
  }
  if (body.lng === undefined || body.lng === '' || !Number.isFinite(lng) || lng < -180 || lng > 180) {
    errors.lng = 'Pick a location on the map';
  }
  if (!sensitiveLocations.every((s) => SENSITIVE_LOCATIONS.includes(s))) {
    errors.sensitiveLocations = `Allowed values: ${SENSITIVE_LOCATIONS.join(', ')}`;
  }
  if (!AFFECTED_AREAS.includes(body.affectedArea)) {
    errors.affectedArea = 'Choose small, medium or large';
  }
  if (address.length > 200) errors.address = 'Address must be 200 characters or fewer';

  return {
    errors,
    value: { description, lat, lng, sensitiveLocations, affectedArea: body.affectedArea, address },
  };
}

// FR-09 body rules, checked before any database read. Pure, unit-tested.
export function validateStatusChange(body = {}) {
  const errors = {};
  const to = body.to;
  const note = typeof body.note === 'string' ? body.note.trim() : '';
  const department = typeof body.department === 'string' ? body.department.trim() : '';

  if (!STATUSES.includes(to)) errors.to = `Status must be one of: ${STATUSES.join(', ')}`;
  if (NOTE_REQUIRED.includes(to) && !note) errors.note = 'A note is required for Rejected and Duplicate';
  if (note.length > 500) errors.note = 'Note must be 500 characters or fewer';
  if (to === 'assigned' && !department) errors.department = 'Choose the department to assign';
  if (department.length > 100) errors.department = 'Department must be 100 characters or fewer';
  if (body.duplicateOf !== undefined && body.duplicateOf !== null && body.duplicateOf !== '' &&
      !mongoose.isValidObjectId(body.duplicateOf)) {
    errors.duplicateOf = 'Not a valid incident id';
  }
  return { errors, value: { to, note, department, duplicateOf: body.duplicateOf || null } };
}

// Pure: is this move in the status flow?
export const canMove = (from, to) => Boolean(STATUS_TRANSITIONS[from]?.includes(to));

// FR-08 query rules. Pure, unit-tested. Returns { errors, filter, sort, page, limit }
export function parseQueueQuery(q = {}) {
  const errors = {};
  const filter = {};
  if (q.status) {
    if (STATUSES.includes(q.status)) filter.status = q.status;
    else errors.status = 'Unknown status';
  }
  if (q.category) {
    if (CATEGORIES.includes(q.category)) {
      // The reviewer's correction wins over the AI's category
      filter.$or = [
        { reviewerCategory: q.category },
        { reviewerCategory: null, 'ai.category': q.category },
      ];
    } else errors.category = 'Unknown category';
  }
  if (q.band) {
    if (PRIORITY_BANDS.includes(q.band)) filter['ai.priority.band'] = q.band;
    else errors.band = 'Band must be High, Medium or Low';
  }
  if (q.aiStatus) {
    if (AI_STATUSES.includes(q.aiStatus)) filter['ai.status'] = q.aiStatus;
    else errors.aiStatus = 'Unknown AI status';
  }
  if (q.needsReview === 'true') {
    // Still waiting for a person: low confidence and no correction yet
    filter['ai.needsReview'] = true;
    filter.reviewerCategory = null;
  }
  const page = Math.max(1, Number.parseInt(q.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(q.limit, 10) || 20));
  const sort =
    q.sort === 'newest' ? { createdAt: -1 } : { 'ai.priority.score': -1, createdAt: -1 }; // priority first
  return { errors, filter, sort, page, limit };
}

// POST /api/incidents — citizen, multipart with field "photo" (FR-04, FR-05)
export async function createIncident(req, res) {
  const { errors, value } = validateIncidentInput(req.body, req.file);
  if (Object.keys(errors).length) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'Please fix the highlighted fields', errors);
  }

  const image = await uploadIncidentPhoto(req.file.buffer);

  let incident;
  try {
    incident = await Incident.create({
      reporterId: req.user.id,
      // Shown as typed until agent 1 returns the masked text, which replaces it
      description: value.description,
      descriptionRaw: value.description,
      image,
      location: { type: 'Point', coordinates: [value.lng, value.lat] }, // [lng, lat]
      address: value.address || undefined,
      sensitiveLocations: value.sensitiveLocations,
      affectedArea: value.affectedArea,
      status: 'submitted',
      ai: { status: 'pending' },
    });
    // First history entry: null -> submitted
    await StatusHistory.create({
      incidentId: incident._id,
      from: null,
      to: 'submitted',
      changedBy: req.user.id,
    });
  } catch (err) {
    if (incident) await Incident.deleteOne({ _id: incident._id });
    await deleteIncidentPhoto(image.publicId);
    throw err;
  }

  // Order of work: answer the citizen at once, then analyse in the background.
  // runAnalysis never throws; a failure is stored as ai.status = "failed" (FR-19).
  res.status(201).json({ incident });
  ensurePlace(incident.toObject()); // place name for the pin, in the background
  runAnalysis(incident._id, 'submit');
}

// GET /api/incidents/mine — citizen, newest first (FR-06)
export async function listMyIncidents(req, res) {
  const incidents = await Incident.find({ reporterId: req.user.id })
    .sort({ createdAt: -1 })
    .select('description image.url status ai.status ai.category ai.priority.band ai.priority.score reviewerCategory createdAt')
    .lean();
  res.json({ incidents });
}

// GET /api/incidents — reviewer queue with filters (FR-08), highest priority first
export async function listIncidents(req, res) {
  const { errors, filter, sort, page, limit } = parseQueueQuery(req.query);
  if (Object.keys(errors).length) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'Invalid filter', errors);
  }
  const [incidents, total] = await Promise.all([
    Incident.find(filter)
      .sort(sort)
      .skip((page - 1) * limit)
      .limit(limit)
      .select(
        'description image.url address status ai.status ai.category ai.bestGuess ai.confidence ' +
          'ai.needsReview ai.priority.band ai.priority.score ai.duplicate.isDuplicate reviewerCategory createdAt',
      )
      .lean(),
    Incident.countDocuments(filter),
  ]);
  res.json({ incidents, total, page, pages: Math.max(1, Math.ceil(total / limit)) });
}

// Shared by the incident page and the PDF: the incident as this user may see it
async function loadIncidentForUser(req) {
  const { id } = req.params;
  assertObjectId(id);

  const isReviewer = isReviewerRole(req.user.role);
  const query = Incident.findById(id);
  // NFR-04: the raw description and the reporter's identity are for reviewers only
  if (isReviewer) query.select('+descriptionRaw').populate('reporterId', 'name email');

  const incident = await query.lean();
  if (!incident) throw new HttpError(404, 'NOT_FOUND', 'Incident not found');

  const ownerId = isReviewer ? incident.reporterId?._id : incident.reporterId;
  if (!isReviewer && String(ownerId) !== req.user.id) {
    throw new HttpError(403, 'FORBIDDEN', 'You can only open your own reports');
  }
  if (!isReviewer) delete incident.ai?.error; // technical detail, reviewers only
  // Reports saved before place names existed (or while the geocoder was down)
  if (!incident.place?.name) {
    const place = await ensurePlace(incident);
    if (place) incident.place = place;
  }

  const history = await StatusHistory.find({ incidentId: id })
    .sort({ createdAt: 1 })
    .populate('changedBy', 'name role')
    .lean();

  // Citizens see who changed a status only by role, never by name
  const statusHistory = history.map((h) => ({
    ...h,
    changedBy: isReviewer ? h.changedBy : { role: h.changedBy?.role },
  }));
  return { incident, statusHistory };
}

// GET /api/incidents/:id — owner or reviewer, with status history (FR-07)
export async function getIncident(req, res) {
  res.json(await loadIncidentForUser(req));
}

// PATCH /api/incidents/:id/status — reviewer (FR-09). 409 if the move is not allowed
export async function changeStatus(req, res) {
  const { errors, value } = validateStatusChange(req.body);
  if (Object.keys(errors).length) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'Please fix the highlighted fields', errors);
  }
  assertObjectId(req.params.id);

  const incident = await Incident.findById(req.params.id).select('status ai.duplicate duplicateOf').lean();
  if (!incident) throw new HttpError(404, 'NOT_FOUND', 'Incident not found');
  if (!canMove(incident.status, value.to)) {
    throw new HttpError(409, 'INVALID_TRANSITION', `Cannot move from ${incident.status} to ${value.to}`);
  }

  const set = { status: value.to, reviewedBy: req.user.id };
  if (value.to === 'assigned') set.assignedDepartment = value.department;
  if (value.to === 'resolved') set.resolvedAt = new Date();
  if (value.to === 'duplicate') {
    const original = value.duplicateOf || incident.duplicateOf || incident.ai?.duplicate?.matchId;
    if (original) set.duplicateOf = original;
  }

  // Only update if nobody changed the status in the meantime
  const updated = await Incident.findOneAndUpdate(
    { _id: incident._id, status: incident.status },
    { $set: set },
    { new: true },
  ).lean();
  if (!updated) {
    throw new HttpError(409, 'INVALID_TRANSITION', 'The status was changed by someone else. Reload the page');
  }

  const entry = await StatusHistory.create({
    incidentId: incident._id,
    from: incident.status,
    to: value.to,
    note: value.note || undefined,
    changedBy: req.user.id,
  });
  res.json({ incident: updated, history: entry });
}

// POST /api/incidents/:id/analyze — reviewer re-runs the AI pipeline (FR-19)
export async function rerunAnalysis(req, res) {
  assertObjectId(req.params.id);
  const incident = await Incident.findById(req.params.id).select('ai.status updatedAt').lean();
  if (!incident) throw new HttpError(404, 'NOT_FOUND', 'Incident not found');
  if (incident.ai?.status === 'pending' && Date.now() - new Date(incident.updatedAt) < RERUN_LOCK_MS) {
    throw new HttpError(409, 'ANALYSIS_RUNNING', 'The AI is already analysing this report');
  }
  await Incident.updateOne({ _id: incident._id }, { $set: { 'ai.status': 'pending' } });
  res.status(202).json({ ai: { status: 'pending' } });
  runAnalysis(incident._id, 'rerun');
}

// PATCH /api/incidents/:id/category — reviewer corrects the AI (FR-16)
export async function correctCategory(req, res) {
  const { category } = req.body || {};
  if (!REVIEWER_CATEGORIES.includes(category)) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'Choose one of the 6 categories', {
      category: `Allowed: ${REVIEWER_CATEGORIES.join(', ')}`,
    });
  }
  assertObjectId(req.params.id);
  const incident = await Incident.findByIdAndUpdate(
    req.params.id,
    { $set: { reviewerCategory: category, reviewedBy: req.user.id } },
    { new: true },
  )
    .select('reviewerCategory ai.category reviewedBy')
    .lean();
  if (!incident) throw new HttpError(404, 'NOT_FOUND', 'Incident not found');
  res.json({ incident });
}

// GET /api/incidents/:id/report.pdf — owner or reviewer (FR-15). Agent 6 builds it.
export async function downloadReport(req, res) {
  const { incident, statusHistory } = await loadIncidentForUser(req);
  delete incident.descriptionRaw; // the PDF only ever shows the masked text
  // Issue 3 (A7 check): the first click hit a sleeping AI service and timed out,
  // so only the second click worked. Now a cold-start error wakes the service
  // (waiting for /health) first, and a cold-start error gets one more try within the same click.
  let pdf;
  try {
    await aiClient.wake().catch(() => {}); // instant when awake; waits out a cold start
    pdf = await aiClient.reportPdf({ incident, statusHistory });
  } catch (err) {
    if (!aiClient.isRetryable(err)) {
      console.warn('PDF failed:', err.message);
      throw new HttpError(502, 'AI_UNAVAILABLE', 'The report could not be generated. Try again in a minute');
    }
    console.warn(`PDF try 1 failed (${err.message}); waking the AI service and retrying`);
    try {
      await aiClient.wake();
      pdf = await aiClient.reportPdf({ incident, statusHistory });
    } catch (err2) {
      console.warn('PDF failed after retry:', err2.message);
      throw new HttpError(502, 'AI_UNAVAILABLE', 'The report service is waking up. Try again in a minute');
    }
  }
  const name = `incident-${String(incident._id).slice(-6).toUpperCase()}.pdf`;
  res.set('Content-Type', 'application/pdf');
  res.set('Content-Disposition', `attachment; filename="${name}"`);
  res.send(pdf);
}
