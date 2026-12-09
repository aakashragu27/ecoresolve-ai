// Display labels for the API's enum values (same enums as server/src/constants/enums.js)

export const CATEGORY_LABELS = {
  plastic_waste: 'Plastic waste',
  mixed_waste: 'Mixed waste',
  water_leak: 'Water leak',
  smoke: 'Smoke',
  sewage: 'Sewage',
  fallen_tree: 'Fallen tree',
  uncertain: 'Uncertain',
};

// Visual conventions: Submitted grey, Verified blue, Assigned purple, In progress amber,
// Resolved green, Rejected red, Duplicate outlined grey. Always shown with the word.
export const STATUS_META = {
  submitted: { label: 'Submitted', bg: '#ECEFF1', fg: '#37474F' },
  verified: { label: 'Verified', bg: '#E3F2FD', fg: '#0D47A1' },
  assigned: { label: 'Assigned', bg: '#F3E5F5', fg: '#6A1B9A' },
  in_progress: { label: 'In progress', bg: '#FFF8E1', fg: '#8D5A00' },
  resolved: { label: 'Resolved', bg: '#E8F5E9', fg: '#1B5E20' },
  rejected: { label: 'Rejected', bg: '#FFEBEE', fg: '#B71C1C' },
  duplicate: { label: 'Duplicate', bg: 'transparent', fg: '#546E7A', outlined: true },
};

// Same flow as STATUS_TRANSITIONS in server/src/constants/enums.js (the API is the real check)
export const STATUS_TRANSITIONS = {
  submitted: ['verified', 'rejected', 'duplicate'],
  verified: ['assigned', 'rejected'],
  assigned: ['in_progress'],
  in_progress: ['resolved'],
  resolved: [],
  rejected: [],
  duplicate: [],
};
export const NOTE_REQUIRED = ['rejected', 'duplicate'];

export const STATUS_OPTIONS = Object.entries(STATUS_META).map(([value, m]) => ({ value, label: m.label }));
export const CATEGORY_OPTIONS = Object.entries(CATEGORY_LABELS).map(([value, label]) => ({ value, label }));
export const REVIEWER_CATEGORY_OPTIONS = CATEGORY_OPTIONS.filter((o) => o.value !== 'uncertain');

// Departments a reviewer can assign to (the AI's recommendation is pre-filled)
export const DEPARTMENTS = [
  'Solid Waste Management',
  'Storm Water Drains',
  'Water Supply (Metro Water)',
  'Sewerage (Metro Water)',
  'Parks and Tree Maintenance',
  'Electricity Board',
  'Fire and Rescue Services',
  'Pollution Control Board',
  'Public Health',
  'Ward Office',
];

export const BAND_COLOURS = {
  High: { bg: '#FFEBEE', fg: '#B71C1C', dot: '#D32F2F' },
  Medium: { bg: '#FFF8E1', fg: '#8D5A00', dot: '#F9A825' },
  Low: { bg: '#E8F5E9', fg: '#1B5E20', dot: '#388E3C' },
};

// The category shown everywhere: the reviewer's correction wins (FR-16)
export const effectiveCategory = (incident) => incident?.reviewerCategory || incident?.ai?.category;

export const timeAgo = (iso) => {
  const mins = Math.round((Date.now() - new Date(iso)) / 60000);
  if (mins < 60) return `${Math.max(mins, 1)} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? '1 day ago' : `${days} days ago`;
};

export const SENSITIVE_LOCATION_OPTIONS = [
  { value: 'school', label: 'School' },
  { value: 'hospital', label: 'Hospital' },
  { value: 'water_body', label: 'Water body' },
  { value: 'residential', label: 'Homes' },
];

export const AFFECTED_AREA_OPTIONS = [
  { value: 'small', label: 'Small' },
  { value: 'medium', label: 'Medium' },
  { value: 'large', label: 'Large' },
];

// Same value as CONFIDENCE_THRESHOLD in ai-service/app/config.py
export const REVIEW_THRESHOLD = 0.45;

// Map starts here until GPS or the citizen moves the pin (Chennai)
export const DEFAULT_MAP_CENTER = { lat: 13.0827, lng: 80.2707 };

export const formatDate = (iso) =>
  new Date(iso).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

// Short, human-friendly incident reference: last 6 characters of the id
export const shortId = (id) => String(id).slice(-6).toUpperCase();
