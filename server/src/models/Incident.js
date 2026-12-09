import mongoose from 'mongoose';
import {
  AFFECTED_AREAS,
  AI_STATUSES,
  CATEGORIES,
  SENSITIVE_LOCATIONS,
  STATUSES,
} from '../constants/enums.js';

const { Schema } = mongoose;

// GeoJSON point. Longitude comes first: coordinates = [lng, lat]
const pointSchema = new Schema(
  {
    type: { type: String, enum: ['Point'], default: 'Point', required: true },
    coordinates: {
      type: [Number],
      required: true,
      validate: {
        validator: (c) =>
          c.length === 2 && c[0] >= -180 && c[0] <= 180 && c[1] >= -90 && c[1] <= 90,
        message: 'coordinates must be [lng, lat]',
      },
    },
  },
  { _id: false },
);

// The latest AI results live on the incident, so one read fills the incident page
const aiSchema = new Schema(
  {
    status: { type: String, enum: AI_STATUSES, default: 'pending' },
    category: { type: String, enum: CATEGORIES },
    confidence: { type: Number, min: 0, max: 1 },
    needsReview: { type: Boolean, default: false },
    // Best real category even when "uncertain", shown to the reviewer (added Phase B)
    bestGuess: { type: String, enum: CATEGORIES },
    scores: { type: Schema.Types.Mixed }, // per-category scores from CLIP
    // Agent 1 result summary (the masked text itself goes to incident.description)
    intake: {
      valid: Boolean,
      maskedCount: Number,
      errors: [String],
    },
    duplicate: {
      isDuplicate: Boolean,
      matchId: { type: Schema.Types.ObjectId, ref: 'Incident' },
      imageSimilarity: Number,
      textSimilarity: Number,
      distanceM: Number,
      candidatesChecked: Number,
      reason: String,
    },
    priority: {
      score: Number,
      band: { type: String, enum: ['High', 'Medium', 'Low'] },
      factors: [{ _id: false, name: String, value: Number, weight: Number, contribution: Number }],
      basedOnCategory: String,
    },
    recommendation: {
      department: String,
      precautions: [String],
      actionSteps: [String],
      sources: [{ _id: false, title: String, url: String }],
      entryKey: String, // which knowledge-base entry was chosen
      matchScore: Number,
      retrieval: String, // chroma | memory | keyword
      basedOnCategory: String,
    },
    error: String, // why the last run failed (shown to reviewers)
    autoRetries: { type: Number, default: 0 }, // runs started by the sweeper (analysisSweeper.js)
    analyzedAt: Date,
    // 512 numbers (CLIP) and 384 numbers (MiniLM). Large, so hidden by default
    embeddings: {
      type: new Schema({ image: [Number], text: [Number] }, { _id: false }),
      select: false,
    },
  },
  { _id: false },
);

const incidentSchema = new Schema(
  {
    reporterId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    description: { type: String, required: true }, // masked text from agent 1
    descriptionRaw: { type: String, select: false }, // original text, reviewers only
    image: {
      url: { type: String, required: true },
      publicId: String,
      width: Number,
      height: Number,
    },
    location: { type: pointSchema, required: true },
    address: { type: String, trim: true, maxlength: 200 },
    // Readable place name for the pin, from reverse geocoding (OpenStreetMap)
    place: {
      name: String,
      fullAddress: String,
      source: String,
    },
    sensitiveLocations: [{ type: String, enum: SENSITIVE_LOCATIONS }],
    affectedArea: { type: String, enum: AFFECTED_AREAS, required: true },
    status: { type: String, enum: STATUSES, default: 'submitted' },
    assignedDepartment: String,
    duplicateOf: { type: Schema.Types.ObjectId, ref: 'Incident' },
    ai: { type: aiSchema, default: () => ({}) },
    reviewerCategory: { type: String, enum: CATEGORIES },
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    resolvedAt: Date, // used for median resolution time
  },
  { timestamps: true },
);

// Indexes from the schema section
incidentSchema.index({ location: '2dsphere' }); // nearby queries (duplicate agent)
incidentSchema.index({ status: 1, createdAt: -1 }); // reviewer list
incidentSchema.index({ reporterId: 1, createdAt: -1 }); // My Reports
incidentSchema.index({ 'ai.priority.score': -1, createdAt: -1 }); // queue sorted by priority

export default mongoose.model('Incident', incidentSchema);
