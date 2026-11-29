import api from './client.js';

// formData holds the field "photo" plus the text fields (multipart/form-data)
export const createIncident = (formData) =>
  api.post('/incidents', formData).then((r) => r.data.incident);

export const fetchMyIncidents = () => api.get('/incidents/mine').then((r) => r.data.incidents);

// Returns { incident, statusHistory }
export const fetchIncident = (id) => api.get(`/incidents/${id}`).then((r) => r.data);
