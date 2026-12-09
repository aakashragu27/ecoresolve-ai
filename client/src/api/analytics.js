import api from './client.js';

// FR-17
export const fetchSummary = () => api.get('/analytics/summary').then((r) => r.data);
export const fetchTrend = (weeks = 8) => api.get('/analytics/trend', { params: { weeks } }).then((r) => r.data);
export const fetchHotspots = (open = false) =>
  api.get('/analytics/hotspots', { params: open ? { open: true } : {} }).then((r) => r.data.points);
