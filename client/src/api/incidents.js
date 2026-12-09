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
// The server waits for a sleeping AI service (cold start) and retries once, so
// the first click can take a minute or two; the timeout leaves room for that.
export async function downloadReport(id) {
  const get = () => api.get(`/incidents/${id}/report.pdf`, { responseType: 'blob', timeout: 300_000 });
  let res;
  try {
    res = await get();
  } catch (err) {
    // One automatic retry when the service was still waking up (Issue 3, A7 check)
    if (![502, 503, 504].includes(err?.response?.status)) throw err;
    res = await get();
  }
  const url = URL.createObjectURL(res.data);
  const a = document.createElement('a');
  a.href = url;
  a.download = `incident-${String(id).slice(-6).toUpperCase()}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
