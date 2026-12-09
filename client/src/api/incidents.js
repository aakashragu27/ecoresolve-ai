import api from './client.js';

// formData holds the field "photo" plus the text fields (multipart/form-data)
export const createIncident = (formData) =>
  api.post('/incidents', formData).then((r) => r.data.incident);

export const fetchMyIncidents = () => api.get('/incidents/mine').then((r) => r.data.incidents);

// Returns { incident, statusHistory }
export const fetchIncident = (id) => api.get(`/incidents/${id}`).then((r) => r.data);

// Reviewer queue (FR-08). params: status, category, band, needsReview, sort, page, limit.
// Returns { incidents, total, page, pages }
export const fetchQueue = (params) => api.get('/incidents', { params }).then((r) => r.data);

// FR-09. body: { to, note, department }
export const changeStatus = (id, body) => api.patch(`/incidents/${id}/status`, body).then((r) => r.data);

// FR-16
export const correctCategory = (id, category) =>
  api.patch(`/incidents/${id}/category`, { category }).then((r) => r.data.incident);

// FR-19: re-run the AI pipeline
export const rerunAnalysis = (id) => api.post(`/incidents/${id}/analyze`).then((r) => r.data);

// FR-15: fetches the PDF with the token, then saves it through a temporary link
export async function downloadReport(id) {
  const res = await api.get(`/incidents/${id}/report.pdf`, { responseType: 'blob', timeout: 90_000 });
  const url = URL.createObjectURL(res.data);
  const a = document.createElement('a');
  a.href = url;
  a.download = `incident-${String(id).slice(-6).toUpperCase()}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
