// Shared enums: one place, so models, validation and tests never disagree.
export const ROLES = ['citizen', 'reviewer', 'admin'];

export const SENSITIVE_LOCATIONS = ['school', 'hospital', 'water_body', 'residential'];

export const AFFECTED_AREAS = ['small', 'medium', 'large'];

export const STATUSES = [
  'submitted',
  'verified',
  'assigned',
  'in_progress',
  'resolved',
  'rejected',
  'duplicate',
];

export const AI_STATUSES = ['pending', 'done', 'failed'];

export const CATEGORIES = [
  'plastic_waste',
  'mixed_waste',
  'water_leak',
  'smoke',
  'sewage',
  'fallen_tree',
  'uncertain',
];

// The categories a reviewer can choose (FR-16): the 6 real ones, not "uncertain"
export const REVIEWER_CATEGORIES = CATEGORIES.filter((c) => c !== 'uncertain');

export const PRIORITY_BANDS = ['High', 'Medium', 'Low'];

// Issue status flow (Requirements doc). Any other move returns HTTP 409.
// resolved, rejected and duplicate are final: no move out of them.
export const STATUS_TRANSITIONS = {
  submitted: ['verified', 'rejected', 'duplicate'],
  verified: ['assigned', 'rejected'],
  assigned: ['in_progress'],
  in_progress: ['resolved'],
  resolved: [],
  rejected: [],
  duplicate: [],
};

// FR-09: these moves need a reviewer note
export const NOTE_REQUIRED = ['rejected', 'duplicate'];

// Not finished yet: used for "unresolved High" in analytics
export const OPEN_STATUSES = ['submitted', 'verified', 'assigned', 'in_progress'];

// FR-20: an admin can switch users between these two roles only
export const ASSIGNABLE_ROLES = ['citizen', 'reviewer'];
