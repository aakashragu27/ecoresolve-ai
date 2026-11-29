import mongoose from 'mongoose';
import { Incident, StatusHistory } from '../models/index.js';
import { AFFECTED_AREAS, SENSITIVE_LOCATIONS } from '../constants/enums.js';
import { deleteIncidentPhoto, uploadIncidentPhoto } from '../services/cloudinary.js';
import HttpError from '../utils/httpError.js';

const REVIEWER_ROLES = ['reviewer', 'admin'];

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

// FR-04 rules. Pure function: unit-tested in tests/incidentValidation.test.js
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
      // Until the Intake agent (Mon 30 Nov) returns maskedDescription,
      // the shown description is the raw text. The pipeline overwrites it.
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

  // Respond at once; the AI pipeline is wired in on Thu 3 Dec (FR-19 order of work)
  res.status(201).json({ incident });
}

// GET /api/incidents/mine — citizen, newest first (FR-06)
export async function listMyIncidents(req, res) {
  const incidents = await Incident.find({ reporterId: req.user.id })
    .sort({ createdAt: -1 })
    .select('description image.url status ai.status ai.category ai.priority.band ai.priority.score createdAt')
    .lean();
  res.json({ incidents });
}

// GET /api/incidents/:id — owner or reviewer, with status history (FR-07)
export async function getIncident(req, res) {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) throw new HttpError(404, 'NOT_FOUND', 'Incident not found');

  const isReviewer = REVIEWER_ROLES.includes(req.user.role);
  const query = Incident.findById(id);
  // NFR-04: the raw description and the reporter's identity are for reviewers only
  if (isReviewer) query.select('+descriptionRaw').populate('reporterId', 'name email');

  const incident = await query.lean();
  if (!incident) throw new HttpError(404, 'NOT_FOUND', 'Incident not found');

  const ownerId = isReviewer ? incident.reporterId?._id : incident.reporterId;
  if (!isReviewer && String(ownerId) !== req.user.id) {
    throw new HttpError(403, 'FORBIDDEN', 'You can only open your own reports');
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

  res.json({ incident, statusHistory });
}
