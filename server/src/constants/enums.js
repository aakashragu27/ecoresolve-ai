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
