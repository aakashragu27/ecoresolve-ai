import api from './client.js';

// FR-20 (admin)
export const fetchUsers = (q) => api.get('/users', { params: q ? { q } : {} }).then((r) => r.data.users);
export const changeRole = (id, role) => api.patch(`/users/${id}/role`, { role }).then((r) => r.data.user);
