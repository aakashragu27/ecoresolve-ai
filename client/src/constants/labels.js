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
